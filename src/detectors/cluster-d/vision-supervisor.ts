import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { PriorityArbitrator } from '../../core/priority-arbitrator';
import {
  type DetectedGameState,
  type GameActivityPack,
  GameActivityPackSchema,
  type VisualRoiRule,
  VisualRoiRuleSchema,
} from '../../shared/pack-schema';

export interface VisionSidecarStatus {
  installed: boolean;
  running: boolean;
  paused: boolean;
  activeGameId: string | null;
  restartAttempts: number;
  lastError: string | null;
}

export interface VisionSupervisorOptions {
  sidecarPath?: string;
  userPacksDir?: string;
  pollIntervalMs?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
  maxRestarts?: number;
  spawnFn?: typeof spawn;
  arbitrator?: PriorityArbitrator;
  now?: () => number;
  onStatusChange?: (status: VisionSidecarStatus) => void;
  onDetection?: (state: DetectedGameState) => void;
}

export function computeNormalizedRoiRect(
  start: { x: number; y: number },
  end: { x: number; y: number },
  canvasWidth: number,
  canvasHeight: number
): { x: number; y: number; w: number; h: number } {
  const cw = Math.max(1, canvasWidth);
  const ch = Math.max(1, canvasHeight);
  const x1 = Math.max(0, Math.min(cw, Math.min(start.x, end.x)));
  const y1 = Math.max(0, Math.min(ch, Math.min(start.y, end.y)));
  const x2 = Math.max(0, Math.min(cw, Math.max(start.x, end.x)));
  const y2 = Math.max(0, Math.min(ch, Math.max(start.y, end.y)));

  const round4 = (n: number) => Math.round(n * 10_000) / 10_000;
  return {
    x: round4(x1 / cw),
    y: round4(y1 / ch),
    w: round4(Math.max(0.01, (x2 - x1) / cw)),
    h: round4(Math.max(0.01, (y2 - y1) / ch)),
  };
}

export class VisionSupervisor {
  private readonly sidecarPath: string;
  private readonly userPacksDir?: string;
  private readonly pollIntervalMs: number;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly maxRestarts: number;
  private readonly spawnFn: typeof spawn;
  private readonly arbitrator?: PriorityArbitrator;
  private readonly nowFn: () => number;
  private readonly onStatusChange?: (status: VisionSidecarStatus) => void;
  private readonly onDetection?: (state: DetectedGameState) => void;

  private proc: ChildProcess | null = null;
  private stdoutBuf = '';
  private activePack: GameActivityPack | null = null;
  private activeRules: VisualRoiRule[] = [];
  private focused = false;
  private paused = true;
  private disposed = false;
  private restartAttempts = 0;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private lastError: string | null = null;
  private pendingGrabResolve: ((res: { ok: boolean; path?: string; width?: number; height?: number; error?: string }) => void) | null = null;

  constructor(options: VisionSupervisorOptions = {}) {
    this.sidecarPath =
      options.sidecarPath ??
      path.join(process.cwd(), 'sidecar', 'presence-vision-sidecar', 'target', 'release', 'presence-vision-sidecar.exe');
    this.userPacksDir = options.userPacksDir;
    this.pollIntervalMs = Math.max(3000, options.pollIntervalMs ?? 3500);
    this.baseBackoffMs = Math.max(50, options.baseBackoffMs ?? 1000);
    this.maxBackoffMs = Math.max(this.baseBackoffMs, options.maxBackoffMs ?? 30_000);
    this.maxRestarts = options.maxRestarts ?? 5;
    this.spawnFn = options.spawnFn ?? spawn;
    this.arbitrator = options.arbitrator;
    this.nowFn = options.now ?? (() => Date.now());
    this.onStatusChange = options.onStatusChange;
    this.onDetection = options.onDetection;
  }

  public isSidecarInstalled(): boolean {
    return fs.existsSync(this.sidecarPath);
  }

  public getStatus(): VisionSidecarStatus {
    return {
      installed: this.isSidecarInstalled(),
      running: Boolean(this.proc && !this.proc.killed),
      paused: this.paused,
      activeGameId: this.activePack?.gameId ?? null,
      restartAttempts: this.restartAttempts,
      lastError: this.lastError,
    };
  }

  public attachClusterDGame(pack: GameActivityPack, roiRules: VisualRoiRule[], isFocused = false): VisionSidecarStatus {
    this.activePack = pack;
    this.activeRules = roiRules;
    this.focused = isFocused;
    this.restartAttempts = 0;
    this.lastError = null;

    if (isFocused) {
      this.ensureStarted();
    } else {
      this.paused = true;
      this.sendCommand({ cmd: 'pause' });
    }
    this.emitStatus();
    return this.getStatus();
  }

  public detachGame(): VisionSidecarStatus {
    this.activePack = null;
    this.activeRules = [];
    this.focused = false;
    this.paused = true;
    this.clearRestartTimer();
    this.stopProcess();
    this.emitStatus();
    return this.getStatus();
  }

  public setForegroundFocus(isFocused: boolean): VisionSidecarStatus {
    this.focused = isFocused;
    if (!this.activePack) return this.getStatus();

    if (isFocused) {
      this.paused = false;
      if (!this.proc) {
        this.ensureStarted();
      } else {
        this.sendCommand({ cmd: 'resume' });
      }
    } else {
      this.paused = true;
      this.sendCommand({ cmd: 'pause' });
    }
    this.emitStatus();
    return this.getStatus();
  }

  public async grabFrame(hwndTitleHint?: string, outputPath?: string): Promise<{
    ok: boolean;
    path?: string;
    width?: number;
    height?: number;
    error?: string;
  }> {
    if (!this.isSidecarInstalled()) {
      return { ok: false, error: 'Vision Sidecar Not Installed (Optional)' };
    }
    if (!this.proc) {
      this.spawnSidecarProcess();
    }
    if (!this.proc) {
      return { ok: false, error: 'Failed to start sidecar process' };
    }

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this.pendingGrabResolve === resolve) {
          this.pendingGrabResolve = null;
          resolve({ ok: false, error: 'Timed out waiting for sidecar frame' });
        }
      }, 4000);
      timer.unref?.();

      this.pendingGrabResolve = (res) => {
        clearTimeout(timer);
        resolve(res);
      };
      this.sendCommand({
        cmd: 'grab_frame',
        hwndTitleHint: hwndTitleHint ?? this.activePack?.title,
        outputPath,
      });
    });
  }

  public saveRoiRuleOverride(pack: GameActivityPack, rawRule: VisualRoiRule): { savedPath: string; rule: VisualRoiRule } {
    if (!this.userPacksDir) {
      throw new Error('userPacksDir is not configured');
    }
    const rule = VisualRoiRuleSchema.parse(rawRule);
    fs.mkdirSync(this.userPacksDir, { recursive: true });
    const targetPath = path.join(this.userPacksDir, `${pack.gameId}.pack.json`);

    let currentPack = pack;
    if (fs.existsSync(targetPath)) {
      try {
        currentPack = GameActivityPackSchema.parse(JSON.parse(fs.readFileSync(targetPath, 'utf8')));
      } catch {
        currentPack = pack;
      }
    }

    const existingRules = currentPack.detectorConfig?.visualSidecar?.roiRules ?? [];
    const filtered = existingRules.filter((r) => r.id !== rule.id);
    const updatedPack: GameActivityPack = {
      ...currentPack,
      detectorConfig: {
        ...currentPack.detectorConfig,
        visualSidecar: {
          pollIntervalMs: currentPack.detectorConfig?.visualSidecar?.pollIntervalMs ?? this.pollIntervalMs,
          confirmTicks: currentPack.detectorConfig?.visualSidecar?.confirmTicks ?? 2,
          roiRules: [...filtered, rule],
        },
      },
    };
    fs.writeFileSync(targetPath, JSON.stringify(updatedPack, null, 2), 'utf8');
    if (this.activePack?.gameId === pack.gameId) {
      this.activeRules = [...filtered, rule];
    }
    return { savedPath: targetPath, rule };
  }

  public dispose(): void {
    this.disposed = true;
    this.clearRestartTimer();
    this.stopProcess();
  }

  private ensureStarted(): void {
    if (this.disposed || !this.activePack || !this.isSidecarInstalled()) return;
    if (!this.proc) {
      this.spawnSidecarProcess();
    }
    if (this.proc) {
      this.paused = false;
      this.sendCommand({
        cmd: 'start',
        gameId: this.activePack.gameId,
        hwndTitleHint: this.activePack.title,
        pollIntervalMs: this.pollIntervalMs,
        roiRules: this.activeRules,
      });
    }
  }

  private spawnSidecarProcess(): void {
    const child = this.spawnFn(this.sidecarPath, [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.proc = child;
    this.stdoutBuf = '';

    child.stdout?.on('data', (chunk: Buffer | string) => {
      this.stdoutBuf += chunk.toString();
      let idx = this.stdoutBuf.indexOf('\n');
      while (idx !== -1) {
        const line = this.stdoutBuf.slice(0, idx).trim();
        this.stdoutBuf = this.stdoutBuf.slice(idx + 1);
        if (line) this.handleNdjsonLine(line);
        idx = this.stdoutBuf.indexOf('\n');
      }
    });

    child.on('exit', (code) => {
      if (this.proc === child) this.proc = null;
      if (this.disposed || !this.activePack || !this.focused) {
        this.emitStatus();
        return;
      }
      if (code !== 0 && this.restartAttempts < this.maxRestarts) {
        this.restartAttempts += 1;
        const delayMs = Math.min(this.maxBackoffMs, this.baseBackoffMs * 2 ** (this.restartAttempts - 1));
        this.lastError = `Sidecar exited (${String(code)}); restarting in ${delayMs}ms`;
        this.emitStatus();
        this.clearRestartTimer();
        this.restartTimer = setTimeout(() => {
          this.restartTimer = null;
          if (!this.disposed && this.activePack && this.focused) {
            this.ensureStarted();
          }
        }, delayMs);
        this.restartTimer.unref?.();
      } else {
        this.emitStatus();
      }
    });
  }

  private handleNdjsonLine(line: string): void {
    try {
      const msg = JSON.parse(line) as Record<string, unknown>;
      if (msg.event === 'detection' && typeof msg.gameId === 'string' && typeof msg.activityId === 'string') {
        const detected: DetectedGameState = {
          gameId: msg.gameId,
          cluster: 'D_PASSIVE_OCR',
          priority: 'DETECTOR_TIER_D',
          activityId: msg.activityId,
          slots: (typeof msg.slots === 'object' && msg.slots !== null ? msg.slots : {}) as Record<string, string>,
          confidence: typeof msg.confidence === 'number' ? msg.confidence : 0.85,
          detectedAt: this.nowFn(),
          sourceLabel: 'Vision OCR Sidecar',
        };
        this.arbitrator?.submitDetection(detected);
        this.onDetection?.(detected);
      } else if (msg.event === 'frame' && this.pendingGrabResolve) {
        const resolve = this.pendingGrabResolve;
        this.pendingGrabResolve = null;
        resolve({
          ok: true,
          path: typeof msg.path === 'string' ? msg.path : undefined,
          width: typeof msg.width === 'number' ? msg.width : undefined,
          height: typeof msg.height === 'number' ? msg.height : undefined,
        });
      } else if (msg.event === 'error' && typeof msg.message === 'string') {
        this.lastError = msg.message;
        if (this.pendingGrabResolve) {
          const resolve = this.pendingGrabResolve;
          this.pendingGrabResolve = null;
          resolve({ ok: false, error: msg.message });
        }
        this.emitStatus();
      }
    } catch {
      // Ignore partial or non-JSON log lines
    }
  }

  private sendCommand(payload: Record<string, unknown>): void {
    if (!this.proc?.stdin?.writable) return;
    try {
      this.proc.stdin.write(`${JSON.stringify(payload)}\n`);
    } catch {
      // Pipe closing
    }
  }

  private stopProcess(): void {
    if (!this.proc) return;
    try {
      this.sendCommand({ cmd: 'stop' });
      this.proc.kill();
    } catch {
      // Ignore already exited
    }
    this.proc = null;
  }

  private clearRestartTimer(): void {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private emitStatus(): void {
    this.onStatusChange?.(this.getStatus());
  }
}
