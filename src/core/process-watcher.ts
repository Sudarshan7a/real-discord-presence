import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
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

const PS_READONLY_QUERY = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class WinFg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
}
"@
$fgPid = 0
$hwnd = [WinFg]::GetForegroundWindow()
if ($hwnd -ne [IntPtr]::Zero) {
  [void][WinFg]::GetWindowThreadProcessId($hwnd, [ref]$fgPid)
}
Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -or $_.Id -eq $fgPid } | ForEach-Object {
  [PSCustomObject]@{
    exeName = "$($_.ProcessName).exe"
    pid = $_.Id
    windowTitle = $_.MainWindowTitle
    isFocused = ($_.Id -eq $fgPid)
  }
} | ConvertTo-Json -Compress
`;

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
      ['-NoProfile', '-NonInteractive', '-Command', PS_READONLY_QUERY],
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

  // Non-privileged named-pipe parity check (EACCES indicates Discord runs elevated)
  const pipes = await discoverDiscordPipes('1247227126416146462', { timeoutMs: 250 });
  const elevationMismatch =
    pipes.length > 0 && pipes.every((p) => p.status === 'access_denied');

  return { processes, elevationMismatch };
}

export class ProcessWatcher extends EventEmitter {
  private timer: NodeJS.Timeout | null = null;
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
    private readonly provider: ProcessSnapshotProvider = queryWindowsProcessesReadOnly
  ) {
    super();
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
  }

  public async pollOnce(): Promise<ProcessWatcherSnapshot> {
    const raw = await this.provider();
    const visibleProcesses = raw.processes.filter((p) => !this.ignoredPids.has(p.pid));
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
      elevationMismatch: Boolean(raw.elevationMismatch),
      scannedAt: Date.now(),
    };

    this.lastSnapshot = snapshot;
    this.emit('snapshot', snapshot);
    return snapshot;
  }
}
