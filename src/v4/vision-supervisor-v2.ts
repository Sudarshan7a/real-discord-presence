import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import type { GameDossier } from '../shared/dossier-schema';
import type { ShmSampleEvent, VisionTickEvent } from './telemetry-types';

export type { ShmSampleEvent, VisionTickEvent } from './telemetry-types';

export interface VisionSupervisorV2Options {
  sidecarPath: string;
  onVisionTick?: (tick: VisionTickEvent) => void;
  onShmSample?: (sample: ShmSampleEvent) => void;
  onError?: (code: string, message: string) => void;
  onStatusChange?: (status: VisionSupervisorV2Status) => void;
}

export interface VisionSupervisorV2Status {
  installed: boolean;
  running: boolean;
  activePackId: string | null;
  restartAttempts: number;
  lastError: string | null;
}

export class VisionSupervisorV2 {
  private child: ChildProcessWithoutNullStreams | null = null;
  private activeDossier: GameDossier | null = null;
  private targetPid: number | undefined;
  private stdoutBuf = '';
  private restartAttempts = 0;
  private restartTimer: NodeJS.Timeout | null = null;
  private lastError: string | null = null;
  private stopping = false;

  constructor(private readonly opts: VisionSupervisorV2Options) {}

  public isSidecarInstalled(): boolean {
    return fs.existsSync(this.opts.sidecarPath);
  }

  public getStatus(): VisionSupervisorV2Status {
    return {
      installed: this.isSidecarInstalled(),
      running: this.child !== null,
      activePackId: this.activeDossier?.packId ?? null,
      restartAttempts: this.restartAttempts,
      lastError: this.lastError,
    };
  }

  public static requiresSidecar(dossier: GameDossier | null): boolean {
    if (!dossier) return false;
    if (dossier.channels.includes('C4')) return true;
    const shmName = dossier.c1?.['shmName'];
    return typeof shmName === 'string' && shmName.length > 0;
  }

  public attachDossier(dossier: GameDossier | null, targetPid?: number): void {
    if (!VisionSupervisorV2.requiresSidecar(dossier)) {
      this.activeDossier = null;
      this.targetPid = undefined;
      this.stopSidecar();
      return;
    }

    this.activeDossier = dossier;
    this.targetPid = targetPid;
    this.restartAttempts = 0;

    if (!this.isSidecarInstalled()) {
      this.lastError = `Sidecar binary not found at ${this.opts.sidecarPath}`;
      this.emitStatus();
      return;
    }

    if (!this.child) {
      this.spawnSidecar();
    } else if (dossier) {
      this.sendConfigureProfile(dossier, targetPid);
    }
  }

  public stopSidecar(): void {
    this.stopping = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.child) {
      try {
        this.child.stdin.write(JSON.stringify({ cmd: 'stop' }) + '\n');
        this.child.stdin.end();
      } catch {
        this.child.kill();
      }
      this.child = null;
    }
    this.stdoutBuf = '';
    this.stopping = false;
    this.emitStatus();
  }

  public replayFrameOffline(pngPath: string, profilePath?: string): Promise<VisionTickEvent | null> {
    if (!this.isSidecarInstalled()) return Promise.resolve(null);
    const args = ['--replay-frame', pngPath];
    if (profilePath) {
      args.push('--profile', profilePath);
    }
    return new Promise((resolve) => {
      let stdout = '';
      let settled = false;
      const done = (tick: VisionTickEvent | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(tick);
      };
      const proc = spawn(this.opts.sidecarPath, args, {
        stdio: ['ignore', 'pipe', 'ignore'],
        windowsHide: true,
        shell: false,
      });
      const timer = setTimeout(() => {
        try {
          proc.kill();
        } catch {
          // ignore
        }
        done(null);
      }, 10_000);
      timer.unref();
      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', (chunk: string) => {
        stdout += chunk;
      });
      proc.on('error', () => done(null));
      proc.on('close', (code) => {
        if (code !== 0 || !stdout) {
          done(null);
          return;
        }
        for (const line of stdout.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const ev = JSON.parse(trimmed) as { event?: string };
            if (ev.event === 'vision_tick') {
              done(ev as VisionTickEvent);
              return;
            }
          } catch {
            // ignore non-json line
          }
        }
        done(null);
      });
    });
  }

  private spawnSidecar(): void {
    if (this.child || !this.isSidecarInstalled()) return;
    this.stopping = false;

    const proc = spawn(this.opts.sidecarPath, [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false,
    });
    this.child = proc;
    this.lastError = null;
    this.emitStatus();

    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk: string) => {
      this.stdoutBuf += chunk;
      const lines = this.stdoutBuf.split(/\r?\n/);
      this.stdoutBuf = lines.pop() ?? '';
      for (const line of lines) {
        this.handleStdoutLine(line.trim());
      }
    });

    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk: string) => {
      const msg = chunk.trim();
      if (msg) {
        this.lastError = msg.slice(0, 240);
      }
    });

    proc.on('exit', (code) => {
      if (this.child === proc) {
        this.child = null;
      }
      this.emitStatus();

      if (!this.stopping && this.activeDossier && VisionSupervisorV2.requiresSidecar(this.activeDossier)) {
        this.restartAttempts += 1;
        this.lastError = `Sidecar exited unexpectedly (code ${code ?? 'null'})`;
        const delayMs = Math.min(30_000, 1000 * 2 ** Math.min(this.restartAttempts - 1, 4));
        this.restartTimer = setTimeout(() => {
          this.restartTimer = null;
          if (this.activeDossier && !this.child) {
            this.spawnSidecar();
          }
        }, delayMs);
        this.restartTimer.unref();
      }
    });

    if (this.activeDossier) {
      this.sendConfigureProfile(this.activeDossier, this.targetPid);
    }
  }

  private sendConfigureProfile(dossier: GameDossier, targetPid?: number): void {
    if (!this.child) return;
    const c4 = dossier.c4 ?? {};
    const shmName = typeof dossier.c1?.['shmName'] === 'string' ? dossier.c1['shmName'] : null;

    const payload = {
      v: 2,
      id: `prof-${Date.now()}`,
      cmd: 'configure_profile',
      targetPid: targetPid ?? null,
      packId: dossier.packId,
      hwndTitleHint: dossier.title,
      pollHz: typeof c4['pollHz'] === 'number' ? c4['pollHz'] : 1.0,
      anchors: Array.isArray(c4['anchors']) ? c4['anchors'] : [],
      ocrRegions: Array.isArray(c4['ocrRegions']) ? c4['ocrRegions'] : [],
      emblemProbes: Array.isArray(c4['emblemProbes']) ? c4['emblemProbes'] : [],
      shmTargets: shmName ? [shmName] : [],
    };

    try {
      this.child.stdin.write(JSON.stringify(payload) + '\n');
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
    }
  }

  private handleStdoutLine(line: string): void {
    if (!line) return;
    try {
      const msg = JSON.parse(line) as { event?: string; code?: string; message?: string };
      if (msg.event === 'vision_tick') {
        this.opts.onVisionTick?.(msg as unknown as VisionTickEvent);
      } else if (msg.event === 'shm_sample') {
        this.opts.onShmSample?.(msg as unknown as ShmSampleEvent);
      } else if (msg.event === 'error') {
        this.lastError = `${msg.code ?? 'ERR'}: ${msg.message ?? 'unknown'}`;
        this.opts.onError?.(msg.code ?? 'ERR', msg.message ?? 'unknown');
      }
    } catch {
      // Ignore malformed line
    }
  }

  private emitStatus(): void {
    this.opts.onStatusChange?.(this.getStatus());
  }
}
