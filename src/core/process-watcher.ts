import { execFile, spawn, type ChildProcessByStdio } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import type { Readable, Writable } from 'node:stream';
import { discoverDiscordPipes } from '../discord/pipe-discovery';
import type { PackRegistry, ResolvedPack } from './pack-registry';

export interface ObservedProcess {
  exeName: string;
  pid: number;
  windowTitle: string;
  isFocused: boolean;
}

export interface ProcessWatcherSnapshot {
  processes: ObservedProcess[];
  foreground: ObservedProcess | null;
  matchedPack: ResolvedPack | null;
  matchedProcess: ObservedProcess | null;
  elevationMismatch: boolean;
  scannedAt: number;
}

export type ProcessSnapshotProvider = () => Promise<{
  processes: ObservedProcess[];
  elevationMismatch?: boolean;
}>;

const ELEVATION_CHECK_INTERVAL_MS = 60_000;
let lastElevationCheckAt = 0;
let cachedElevationMismatch = false;

// Lightweight fallback query (no inline C# Add-Type compilation).
const PS_FALLBACK_QUERY = `
Get-Process | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object {
  [PSCustomObject]@{
    exeName = "$($_.ProcessName).exe"
    pid = $_.Id
    windowTitle = $_.MainWindowTitle
    isFocused = $false
  }
} | ConvertTo-Json -Compress
`;

async function checkElevationParityThrottled(force = false): Promise<boolean> {
  const now = Date.now();
  if (!force && now - lastElevationCheckAt < ELEVATION_CHECK_INTERVAL_MS) {
    return cachedElevationMismatch;
  }
  lastElevationCheckAt = now;
  const pipes = await discoverDiscordPipes('1247227126416146462', { timeoutMs: 250 });
  cachedElevationMismatch = pipes.length > 0 && pipes.every((p) => p.status === 'access_denied');
  return cachedElevationMismatch;
}

export async function queryWindowsProcessesReadOnly(): Promise<{
  processes: ObservedProcess[];
  elevationMismatch: boolean;
}> {
  if (process.platform !== 'win32') {
    return { processes: [], elevationMismatch: false };
  }

  const processes = await new Promise<ObservedProcess[]>((resolve) => {
    execFile(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', PS_FALLBACK_QUERY],
      { windowsHide: true, timeout: 4000 },
      (err, stdout) => {
        if (err || !stdout.trim()) {
          resolve([]);
          return;
        }
        try {
          const parsed: unknown = JSON.parse(stdout.trim());
          const items = Array.isArray(parsed) ? parsed : [parsed];
          const out: ObservedProcess[] = [];
          for (const raw of items) {
            if (!raw || typeof raw !== 'object') continue;
            const r = raw as Record<string, unknown>;
            if (typeof r.exeName !== 'string' || typeof r.pid !== 'number') continue;
            out.push({
              exeName: r.exeName,
              pid: r.pid,
              windowTitle: typeof r.windowTitle === 'string' ? r.windowTitle : '',
              isFocused: Boolean(r.isFocused),
            });
          }
          resolve(out);
        } catch {
          resolve([]);
        }
      }
    );
  });

  const elevationMismatch = await checkElevationParityThrottled();
  return { processes, elevationMismatch };
}

export class ProcessWatcher extends EventEmitter {
  private timer: NodeJS.Timeout | null = null;
  private watchProc: ChildProcessByStdio<Writable, Readable, null> | null = null;
  private watchBuf = '';
  private readonly usesCustomProvider: boolean;
  private watcherSidecarPath?: string;
  private ignoredPids = new Set<number>();
  private lastSnapshot: ProcessWatcherSnapshot = {
    processes: [],
    foreground: null,
    matchedPack: null,
    matchedProcess: null,
    elevationMismatch: false,
    scannedAt: 0,
  };

  constructor(
    private readonly registry: PackRegistry,
    private readonly provider: ProcessSnapshotProvider = queryWindowsProcessesReadOnly,
    opts?: { watcherSidecarPath?: string }
  ) {
    super();
    this.usesCustomProvider = provider !== queryWindowsProcessesReadOnly;
    this.watcherSidecarPath = opts?.watcherSidecarPath;
  }

  public getLastSnapshot(): ProcessWatcherSnapshot {
    return this.lastSnapshot;
  }

  public setIgnoredPid(pid: number | null): void {
    this.ignoredPids.clear();
    if (pid && Number.isInteger(pid) && pid > 0) {
      this.ignoredPids.add(pid);
    }
  }

  public setIgnoredPids(pids: Iterable<number>): void {
    this.ignoredPids = new Set(Array.from(pids).filter((p) => Number.isInteger(p) && p > 0));
  }

  public start(intervalMs = 3000): void {
    this.stop();
    if (
      !this.usesCustomProvider &&
      process.platform === 'win32' &&
      this.watcherSidecarPath &&
      fs.existsSync(this.watcherSidecarPath)
    ) {
      this.startSidecarWatcher(this.watcherSidecarPath);
      return;
    }
    this.timer = setInterval(() => {
      void this.pollOnce();
    }, Math.max(1000, intervalMs));
    this.timer.unref();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.watchProc) {
      const proc = this.watchProc;
      this.watchProc = null;
      this.watchBuf = '';
      try {
        proc.stdin.write('stop\n');
        proc.stdin.end();
      } catch {
        proc.kill();
      }
    }
  }

  public async pollOnce(): Promise<ProcessWatcherSnapshot> {
    const raw = await this.provider();
    return this.applyProcesses(raw.processes, Boolean(raw.elevationMismatch));
  }

  private startSidecarWatcher(exePath: string): void {
    const proc = spawn(exePath, ['--watch-windows'], {
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
      shell: false,
    });
    this.watchProc = proc;
    this.watchBuf = '';

    void checkElevationParityThrottled(true).then((mismatch) => {
      if (this.lastSnapshot.elevationMismatch !== mismatch) {
        this.applyProcesses(this.lastSnapshot.processes, mismatch);
      }
    });

    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk: string) => {
      this.watchBuf += chunk;
      const lines = this.watchBuf.split(/\r?\n/);
      this.watchBuf = lines.pop() ?? '';
      for (const raw of lines) {
        const trimmed = raw.trim();
        if (!trimmed) continue;
        try {
          const msg = JSON.parse(trimmed) as { event?: string; processes?: ObservedProcess[] };
          if (msg.event === 'windows_snapshot' && Array.isArray(msg.processes)) {
            void checkElevationParityThrottled().then((mismatch) => {
              this.applyProcesses(msg.processes ?? [], mismatch);
            });
          }
        } catch {
          // Ignore malformed NDJSON line
        }
      }
    });

    proc.on('exit', () => {
      if (this.watchProc === proc) {
        this.watchProc = null;
      }
    });
  }

  private applyProcesses(rawProcesses: ObservedProcess[], elevationMismatch: boolean): ProcessWatcherSnapshot {
    const visibleProcesses = rawProcesses.filter((p) => !this.ignoredPids.has(p.pid));
    const foreground = visibleProcesses.find((p) => p.isFocused) ?? null;

    let matchedPack: ResolvedPack | null = null;
    let matchedProcess: ObservedProcess | null = null;

    if (foreground) {
      const fgMatch = this.registry.resolveByExecutable(foreground.exeName);
      if (fgMatch) {
        matchedPack = fgMatch;
        matchedProcess = foreground;
      }
    }

    if (!matchedPack) {
      for (const proc of visibleProcesses) {
        const hit = this.registry.resolveByExecutable(proc.exeName);
        if (hit) {
          matchedPack = hit;
          matchedProcess = proc;
          break;
        }
      }
    }

    const snapshot: ProcessWatcherSnapshot = {
      processes: visibleProcesses,
      foreground,
      matchedPack,
      matchedProcess,
      elevationMismatch,
      scannedAt: Date.now(),
    };

    this.lastSnapshot = snapshot;
    this.emit('snapshot', snapshot);
    return snapshot;
  }
}
