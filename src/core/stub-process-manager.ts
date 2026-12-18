import { execFile, spawn, type ChildProcessByStdio } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Writable } from 'node:stream';
import { promisify } from 'node:util';
import type { ResolvedStubExecutable } from '../shared/stub-schema';

const execFileAsync = promisify(execFile);

export interface ActiveStubMetadata {
  pid: number;
  appId: string;
  stagedExePath: string;
  startedAtMs: number;
}

export interface StubProcessManagerOptions {
  stubBinaryPath: string;
  userDataDir: string;
  stubsRootDir?: string;
  retryDelaysMs?: number[];
  fsOps?: {
    link: (existingPath: string, newPath: string) => Promise<void>;
    copyFile: (src: string, dest: string) => Promise<void>;
  };
  queryProcessPath?: (pid: number) => Promise<string | null>;
}

const DEFAULT_RETRY_DELAYS = [150, 400, 800];

export function defaultStubsRootDir(localAppData?: string): string {
  const base = localAppData ?? process.env['LOCALAPPDATA'] ?? path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, 'game-presence-emulator', 'stubs');
}

async function queryWindowsProcessPath(pid: number): Promise<string | null> {
  if (process.platform !== 'win32') return null;
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).Path`],
      { windowsHide: true, timeout: 2500 }
    );
    const trimmed = stdout.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export class StubProcessManager {
  public readonly stubsRootDir: string;
  private readonly stateFilePath: string;
  private readonly retryDelaysMs: number[];
  private readonly fsOps: {
    link: (existingPath: string, newPath: string) => Promise<void>;
    copyFile: (src: string, dest: string) => Promise<void>;
  };
  private readonly queryProcessPath: (pid: number) => Promise<string | null>;

  private activeChild: ChildProcessByStdio<Writable, null, null> | null = null;
  private activeMeta: ActiveStubMetadata | null = null;

  constructor(private readonly opts: StubProcessManagerOptions) {
    this.stubsRootDir = path.resolve(opts.stubsRootDir ?? defaultStubsRootDir());
    this.stateFilePath = path.join(opts.userDataDir, 'state', 'active-stub.json');
    this.retryDelaysMs = opts.retryDelaysMs ?? DEFAULT_RETRY_DELAYS;
    this.fsOps = opts.fsOps ?? {
      link: (a, b) => fsp.link(a, b),
      copyFile: (a, b) => fsp.copyFile(a, b),
    };
    this.queryProcessPath = opts.queryProcessPath ?? queryWindowsProcessPath;
  }

  public getActiveStub(): ActiveStubMetadata | null {
    return this.activeMeta ? { ...this.activeMeta } : null;
  }

  public isBinaryAvailable(): boolean {
    return fs.existsSync(this.opts.stubBinaryPath);
  }

  public assertContainedPath(targetPath: string): string {
    const resolvedRoot = path.resolve(this.stubsRootDir);
    const resolvedTarget = path.resolve(targetPath);
    const prefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;
    if (!resolvedTarget.toLowerCase().startsWith(prefix.toLowerCase())) {
      throw new Error(`Stub path escapes stubsRoot containment: ${resolvedTarget}`);
    }
    return resolvedTarget;
  }

  public async stageExecutable(appId: string, relativeExePath: string): Promise<string> {
    if (!/^\d{17,20}$/.test(appId)) {
      throw new Error(`Invalid appId for stub staging: ${appId}`);
    }
    if (!this.isBinaryAvailable()) {
      throw new Error(`Stub binary missing at ${this.opts.stubBinaryPath}`);
    }

    const segments = relativeExePath.replace(/\\/g, '/').split('/').filter(Boolean);
    const stagedExePath = this.assertContainedPath(path.join(this.stubsRootDir, appId, ...segments));
    const parentDir = this.assertContainedPath(path.dirname(stagedExePath));
    await fsp.mkdir(parentDir, { recursive: true });

    const srcStat = await fsp.stat(this.opts.stubBinaryPath);
    try {
      const existingStat = await fsp.stat(stagedExePath);
      if (existingStat.size === srcStat.size && existingStat.ino !== 0 && existingStat.ino === srcStat.ino) {
        return stagedExePath;
      }
      this.assertContainedPath(stagedExePath);
      await fsp.rm(stagedExePath, { force: true });
    } catch {
      // File does not exist yet
    }

    let useCopyFallback = false;
    await this.retryOnAvLock(async () => {
      this.assertContainedPath(stagedExePath);
      if (useCopyFallback) {
        await this.fsOps.copyFile(this.opts.stubBinaryPath, stagedExePath);
        return;
      }
      try {
        await this.fsOps.link(this.opts.stubBinaryPath, stagedExePath);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === 'EXDEV') {
          useCopyFallback = true;
          await this.fsOps.copyFile(this.opts.stubBinaryPath, stagedExePath);
        } else {
          throw err;
        }
      }
    });

    return stagedExePath;
  }

  public async start(appId: string, resolved: ResolvedStubExecutable): Promise<ActiveStubMetadata> {
    if (!resolved.relativePath) {
      throw new Error('Cannot start stub without a valid relative executable path');
    }
    await this.stop();

    const stagedExePath = await this.stageExecutable(appId, resolved.relativePath);
    const cwd = path.dirname(stagedExePath);

    const child = await this.retryOnAvLock(async () => {
      const proc = spawn(stagedExePath, resolved.parsedArgs, {
        cwd,
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'ignore', 'ignore'],
      });
      await new Promise<void>((resolve, reject) => {
        proc.once('spawn', () => resolve());
        proc.once('error', reject);
      });
      return proc;
    });

    const pid = child.pid;
    if (!pid || pid <= 0) {
      throw new Error('Stub process spawned without a valid PID');
    }

    this.activeChild = child;
    this.activeMeta = {
      pid,
      appId,
      stagedExePath,
      startedAtMs: Date.now(),
    };

    child.once('exit', () => {
      if (this.activeChild === child) {
        this.activeChild = null;
        this.activeMeta = null;
        void this.removeStateFile();
      }
    });

    await this.writeStateFile(this.activeMeta);
    return { ...this.activeMeta };
  }

  public async stop(): Promise<void> {
    const child = this.activeChild;
    this.activeChild = null;
    this.activeMeta = null;

    if (child) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(() => {
          try {
            child.kill();
          } catch {
            // ignore
          }
          done();
        }, 250);
        timer.unref();
        child.once('exit', done);
        try {
          child.stdin.end();
        } catch {
          child.kill();
          done();
        }
      });
    }

    await this.removeStateFile();
  }

  public async sweepOrphanedStub(): Promise<boolean> {
    if (!fs.existsSync(this.stateFilePath)) return false;
    try {
      const raw = JSON.parse(await fsp.readFile(this.stateFilePath, 'utf8')) as Partial<ActiveStubMetadata>;
      if (typeof raw.pid === 'number' && raw.pid > 0) {
        let alive = false;
        try {
          process.kill(raw.pid, 0);
          alive = true;
        } catch {
          alive = false;
        }
        if (alive) {
          const procPath = await this.queryProcessPath(raw.pid);
          const rootPrefix = (this.stubsRootDir.endsWith(path.sep) ? this.stubsRootDir : this.stubsRootDir + path.sep).toLowerCase();
          if (procPath && path.resolve(procPath).toLowerCase().startsWith(rootPrefix)) {
            try {
              process.kill(raw.pid);
            } catch {
              // ignore
            }
          }
        }
      }
    } catch {
      // Ignore corrupt state file
    } finally {
      await this.removeStateFile();
    }
    return true;
  }

  public async clearStubCache(): Promise<{ clearedFiles: number }> {
    await this.stop();
    if (!fs.existsSync(this.stubsRootDir)) return { clearedFiles: 0 };

    let clearedFiles = 0;
    const entries = await fsp.readdir(this.stubsRootDir, { withFileTypes: true });
    for (const entry of entries) {
      const target = this.assertContainedPath(path.join(this.stubsRootDir, entry.name));
      await fsp.rm(target, { recursive: true, force: true });
      clearedFiles += 1;
    }
    return { clearedFiles };
  }

  private async retryOnAvLock<T>(op: () => Promise<T>): Promise<T> {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= this.retryDelaysMs.length; attempt++) {
      try {
        return await op();
      } catch (err) {
        lastErr = err;
        const code = (err as NodeJS.ErrnoException).code;
        const isTransient = code === 'EBUSY' || code === 'EPERM';
        const delay = this.retryDelaysMs[attempt];
        if (!isTransient || delay === undefined) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, delay));
      }
    }
    throw lastErr;
  }

  private async writeStateFile(meta: ActiveStubMetadata): Promise<void> {
    await fsp.mkdir(path.dirname(this.stateFilePath), { recursive: true });
    await fsp.writeFile(this.stateFilePath, JSON.stringify(meta, null, 2), 'utf8');
  }

  private async removeStateFile(): Promise<void> {
    await fsp.rm(this.stateFilePath, { force: true }).catch(() => {});
  }
}
