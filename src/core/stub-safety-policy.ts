import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ResolvedStubExecutable, StubBlockReason } from '../shared/stub-schema';

const execFileAsync = promisify(execFile);

export interface StubSafetyVerdict {
  allowed: boolean;
  blockReason: StubBlockReason | null;
  detail: string | null;
}

export interface StubSafetyCheckDeps {
  getRunningExecutables?: () => Promise<Array<{ exeName: string; pid: number }>>;
  getActiveStubPid?: () => number | null;
  checkElevationMismatch?: () => Promise<boolean>;
  getActiveAntiCheatRuntimes?: () => Promise<string[]>;
}

export async function queryWindowsAntiCheatRuntimes(): Promise<string[]> {
  if (process.platform !== 'win32') return [];
  try {
    const cmd =
      "$procs = (Get-Process -ErrorAction SilentlyContinue | Select-Object -ExpandProperty ProcessName); " +
      "$svcs = (Get-Service -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Running' } | Select-Object -ExpandProperty Name); " +
      "@($procs + $svcs) | Sort-Object -Unique | ConvertTo-Json -Compress";
    const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], {
      windowsHide: true,
      timeout: 3500,
    });
    const parsed: unknown = JSON.parse(stdout.trim() || '[]');
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export class StubSafetyPolicy {
  constructor(private readonly deps: StubSafetyCheckDeps = {}) {}

  public async evaluate(
    appId: string,
    resolved: ResolvedStubExecutable
  ): Promise<StubSafetyVerdict> {
    if (!/^\d{17,20}$/.test(appId) || resolved.tier === 'tier4_ipc_only' || !resolved.relativePath) {
      return {
        allowed: false,
        blockReason: 'NO_WIN32_EXECUTABLE',
        detail: 'Title has no valid Win32 non-launcher executable; using IPC-only mode.',
      };
    }

    const stubPid = this.deps.getActiveStubPid?.() ?? null;
    if (this.deps.getRunningExecutables) {
      const running = await this.deps.getRunningExecutables();
      const targetExeNames = new Set(
        resolved.candidates.map((c) => c.relativePath.split('/').pop()!.toLowerCase())
      );
      const realHit = running.find(
        (p) => p.pid !== stubPid && targetExeNames.has(p.exeName.toLowerCase())
      );
      if (realHit) {
        return {
          allowed: false,
          blockReason: 'REAL_GAME_RUNNING',
          detail: `Real game process (${realHit.exeName}, PID ${realHit.pid}) is already running.`,
        };
      }
    }

    if (this.deps.checkElevationMismatch) {
      const mismatch = await this.deps.checkElevationMismatch();
      if (mismatch) {
        return {
          allowed: false,
          blockReason: 'ELEVATION_MISMATCH',
          detail: 'Launcher is elevated while Discord Desktop runs non-elevated.',
        };
      }
    }

    if (resolved.guardedAntiCheatServices.length > 0) {
      const activeRuntimes = this.deps.getActiveAntiCheatRuntimes
        ? await this.deps.getActiveAntiCheatRuntimes()
        : await queryWindowsAntiCheatRuntimes();
      const normalized = new Set(activeRuntimes.map((r) => r.toLowerCase().replace(/\.exe$/, '')));
      const hit = resolved.guardedAntiCheatServices.find((svc) =>
        normalized.has(svc.toLowerCase().replace(/\.exe$/, ''))
      );
      if (hit) {
        return {
          allowed: false,
          blockReason: 'ANTICHEAT_ACTIVE',
          detail: `Guarded anti-cheat runtime '${hit}' is active; falling back to IPC-only.`,
        };
      }
    }

    return { allowed: true, blockReason: null, detail: null };
  }
}
