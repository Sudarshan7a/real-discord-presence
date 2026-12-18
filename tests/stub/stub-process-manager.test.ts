import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { StubProcessManager } from '../../src/core/stub-process-manager';

const STUB_EXE = path.join(
  process.cwd(),
  'sidecar',
  'presence-stub',
  'target',
  'release',
  'presence-stub.exe'
);

const tmpDirs: string[] = [];

function mkTmp(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

describe('Phase S2: StubProcessManager', () => {
  it('enforces stubsRoot containment, falls back from EXDEV to copyFile, and retries EBUSY', async () => {
    const root = mkTmp('s2-root-');
    const stubsDir = path.join(root, 'stubs');
    const userData = path.join(root, 'userData');

    const mgr = new StubProcessManager({ stubBinaryPath: STUB_EXE, userDataDir: userData, stubsRootDir: stubsDir });
    expect(() => mgr.assertContainedPath(path.join(root, 'outside.exe'))).toThrow(/containment/i);

    let linkAttempts = 0;
    let copyAttempts = 0;
    const mgrExdev = new StubProcessManager({
      stubBinaryPath: STUB_EXE,
      userDataDir: userData,
      stubsRootDir: stubsDir,
      retryDelaysMs: [5, 5, 5],
      fsOps: {
        link: async () => {
          linkAttempts += 1;
          const err = new Error('EXDEV') as NodeJS.ErrnoException;
          err.code = 'EXDEV';
          throw err;
        },
        copyFile: async (src, dest) => {
          copyAttempts += 1;
          if (copyAttempts === 1) {
            const busy = new Error('EBUSY') as NodeJS.ErrnoException;
            busy.code = 'EBUSY';
            throw busy;
          }
          await fsp.copyFile(src, dest);
        },
      },
    });

    const staged = await mgrExdev.stageExecutable('123456789012345678', 'bin/x64/Game.exe');
    expect(linkAttempts).toBe(1);
    expect(copyAttempts).toBe(2);
    expect(fs.existsSync(staged)).toBe(true);
  });

  it('uses NTFS hardlink, starts & stops stub cleanly, and safely ignores non-stub PIDs in orphan sweeper', async () => {
    const root = mkTmp('s2-live-');
    const stubsDir = path.join(root, 'stubs');
    const userData = path.join(root, 'userData');
    const localStubBin = path.join(root, 'presence-stub.exe');
    fs.copyFileSync(STUB_EXE, localStubBin);

    const mgr = new StubProcessManager({ stubBinaryPath: localStubBin, userDataDir: userData, stubsRootDir: stubsDir });
    const meta = await mgr.start('123456789012345678', {
      tier: 'tier1_direct',
      relativePath: 'Balatro.exe',
      parsedArgs: ['--test'],
      candidates: [{ relativePath: 'Balatro.exe', parsedArgs: ['--test'], hasSubdirs: false }],
      guardedAntiCheatServices: [],
    });

    expect(meta.pid).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(userData, 'state', 'active-stub.json'))).toBe(true);

    // Same inode on same NTFS volume
    const srcStat = fs.statSync(localStubBin);
    const dstStat = fs.statSync(meta.stagedExePath);
    expect(dstStat.ino).toBe(srcStat.ino);

    await mgr.stop();
    expect(fs.existsSync(path.join(userData, 'state', 'active-stub.json'))).toBe(false);

    // Orphan sweeper refuses to kill a recycled PID belonging to another process (e.g., node.exe = process.pid)
    fs.mkdirSync(path.join(userData, 'state'), { recursive: true });
    fs.writeFileSync(
      path.join(userData, 'state', 'active-stub.json'),
      JSON.stringify({ pid: process.pid, appId: '123456789012345678', stagedExePath: meta.stagedExePath, startedAtMs: Date.now() })
    );
    const mgrSweep = new StubProcessManager({
      stubBinaryPath: STUB_EXE,
      userDataDir: userData,
      stubsRootDir: stubsDir,
      queryProcessPath: async () => process.execPath,
    });
    await mgrSweep.sweepOrphanedStub();
    expect(fs.existsSync(path.join(userData, 'state', 'active-stub.json'))).toBe(false);

    const cleared = await mgrSweep.clearStubCache();
    expect(cleared.clearedFiles).toBe(1);
  });
});
