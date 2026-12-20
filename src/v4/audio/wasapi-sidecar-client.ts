import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import type { SmtcNowPlaying } from './schemas';

export interface WasapiSidecarClientOptions {
  binaryPath: string;
  onError?: (message: string) => void;
}

/**
 * Lazy NDJSON client for `sidecar/presence-audio-sidecar.exe`.
 * Zero sockets, `shell: false`, 0 MB RAM when idle, auto-restores WASAPI volumes on EOF.
 */
export class WasapiSidecarClient {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private stdoutBuf = '';
  private lastError: string | null = null;
  private pendingSmtc: Array<(media: SmtcNowPlaying | null) => void> = [];

  constructor(private readonly opts: WasapiSidecarClientOptions) {}

  public isInstalled(): boolean {
    return fs.existsSync(this.opts.binaryPath);
  }

  public isRunning(): boolean {
    return this.proc !== null;
  }

  public getLastError(): string | null {
    return this.lastError;
  }

  public duck(targets: Record<string, number>, rampMs = 250): boolean {
    if (!this.ensureStarted()) return false;
    return this.send({ cmd: 'duck', targets, rampMs });
  }

  public restore(targets: string[], rampMs = 800): boolean {
    if (!this.proc) return true;
    return this.send({ cmd: 'restore', targets, rampMs });
  }

  public restoreAll(rampMs = 800): boolean {
    if (!this.proc) return true;
    return this.send({ cmd: 'restore_all', rampMs });
  }

  public querySmtc(timeoutMs = 2500): Promise<SmtcNowPlaying | null> {
    if (!this.ensureStarted()) return Promise.resolve(null);
    return new Promise((resolve) => {
      let settled = false;
      const done = (media: SmtcNowPlaying | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(media);
      };
      const timer = setTimeout(() => {
        this.pendingSmtc = this.pendingSmtc.filter((fn) => fn !== done);
        done(null);
      }, timeoutMs);
      timer.unref();
      this.pendingSmtc.push(done);
      if (!this.send({ cmd: 'query_smtc' })) {
        this.pendingSmtc = this.pendingSmtc.filter((fn) => fn !== done);
        done(null);
      }
    });
  }

  public stop(): void {
    if (!this.proc) return;
    const proc = this.proc;
    this.proc = null;
    this.stdoutBuf = '';
    for (const resolve of this.pendingSmtc.splice(0)) resolve(null);
    try {
      proc.stdin.write(`${JSON.stringify({ cmd: 'stop' })}\n`);
      proc.stdin.end();
    } catch {
      proc.kill();
    }
  }

  private ensureStarted(): boolean {
    if (this.proc) return true;
    if (!this.isInstalled()) {
      this.lastError = `Audio sidecar not found at ${this.opts.binaryPath}`;
      return false;
    }
    const proc = spawn(this.opts.binaryPath, [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false,
    });
    this.proc = proc;
    this.lastError = null;

    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk: string) => {
      this.stdoutBuf += chunk;
      const lines = this.stdoutBuf.split(/\r?\n/);
      this.stdoutBuf = lines.pop() ?? '';
      for (const raw of lines) {
        this.handleLine(raw.trim());
      }
    });
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk: string) => {
      const msg = chunk.trim();
      if (msg) {
        this.lastError = msg.slice(0, 240);
        this.opts.onError?.(this.lastError);
      }
    });
    proc.on('exit', () => {
      if (this.proc === proc) {
        this.proc = null;
      }
      for (const resolve of this.pendingSmtc.splice(0)) resolve(null);
    });
    return true;
  }

  private send(payload: Record<string, unknown>): boolean {
    if (!this.proc?.stdin.writable) return false;
    try {
      this.proc.stdin.write(`${JSON.stringify(payload)}\n`);
      return true;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      return false;
    }
  }

  private handleLine(line: string): void {
    if (!line) return;
    try {
      const msg = JSON.parse(line) as { event?: string; message?: string; media?: SmtcNowPlaying | null };
      if (msg.event === 'smtc') {
        const next = this.pendingSmtc.shift();
        next?.(msg.media ?? null);
      } else if (msg.event === 'error' && msg.message) {
        this.lastError = msg.message;
        this.opts.onError?.(msg.message);
      }
    } catch {
      // Ignore malformed line
    }
  }
}
