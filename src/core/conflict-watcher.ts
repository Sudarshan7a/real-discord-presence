import { execFile } from 'node:child_process';
import type { ConflictPauseConfig } from '../shared/types';

export type ProcessLister = () => Promise<string[]>;

/**
 * Parses `tasklist /FO CSV /NH` output into lowercased executable names.
 */
export function parseTasklistCsv(stdout: string): string[] {
  const names: string[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('"')) continue;
    const endQuote = line.indexOf('"', 1);
    if (endQuote <= 1) continue;
    const exeName = line.slice(1, endQuote).trim().toLowerCase();
    if (exeName) names.push(exeName);
  }
  return names;
}

export function listWindowsProcesses(): Promise<string[]> {
  if (process.platform !== 'win32') {
    return Promise.resolve([]);
  }

  return new Promise((resolve) => {
    execFile(
      'tasklist',
      ['/FO', 'CSV', '/NH'],
      { windowsHide: true, timeout: 3000 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve([]);
          return;
        }
        resolve(parseTasklistCsv(stdout));
      }
    );
  });
}

/**
 * Strictly read-only, opt-in watcher checking if a user-configured real game process is running.
 */
export class ConflictWatcher {
  constructor(private readonly listProcesses: ProcessLister = listWindowsProcesses) {}

  public async findRunningConflict(config: ConflictPauseConfig): Promise<string | null> {
    if (!config.enabled || config.watchedProcesses.length === 0) {
      return null;
    }

    const targets = new Map<string, string>();
    for (const proc of config.watchedProcesses) {
      const cleaned = proc.trim().toLowerCase();
      if (cleaned) targets.set(cleaned, proc.trim());
    }
    if (targets.size === 0) return null;

    const running = await this.listProcesses();
    for (const exe of running) {
      const match = targets.get(exe);
      if (match) return match;
    }
    return null;
  }
}
