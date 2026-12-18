import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { StubProcessManager } from '../../src/core/stub-process-manager';
import { StubSafetyPolicy } from '../../src/core/stub-safety-policy';
import { resolveStubExecutable } from '../../src/games/executable-resolver';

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

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

afterEach(() => {
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

describe('Phase S5: E2E 8-Scenario Stub Regression Matrix', () => {
  it('verifies Tier 1, Tier 2, Tier 4, Tier 5, EXDEV, EBUSY, takeover, and SIGKILL orphan sweep', async () => {
    const root = mkTmp('s5-matrix-');
    const localBin = path.join(root, 'presence-stub.exe');
    fs.copyFileSync(STUB_EXE, localBin);
    const stubsDir = path.join(root, 'stubs');
    const userData = path.join(root, 'userData');

    const mgr = new StubProcessManager({ stubBinaryPath: localBin, userDataDir: userData, stubsRootDir: stubsDir });

    // 1. Tier 1 Direct Win32 -> hardlinks stub, spawns with shell:false, cleans up on stop
    const r1 = resolveStubExecutable({
      titleOrPackId: 'balatro',
      executables: [{ name: 'Balatro.exe', os: 'win32', is_launcher: false }],
    });
    expect(r1.tier).toBe('tier1_direct');
    const m1 = await mgr.start('1210345678901234567', r1);
    expect(fs.statSync(m1.stagedExePath).ino).toBe(fs.statSync(localBin).ino);
    await mgr.stop();
    expect(isPidAlive(m1.pid)).toBe(false);

    // 2. Tier 2 multi-segment path + quoted CLI arguments
    const r2 = resolveStubExecutable({
      titleOrPackId: 'cyberpunk-2077',
      executables: [{ name: 'bin/x64/Cyberpunk2077.exe', os: 'win32', is_launcher: false, arguments: '--launcher-skip -mod "V4 Test"' }],
    });
    expect(r2.tier).toBe('tier2_path_or_args');
    expect(r2.parsedArgs).toEqual(['--launcher-skip', '-mod', 'V4 Test']);
    const m2 = await mgr.start('787443973538971748', r2);
    expect(m2.stagedExePath.replace(/\\/g, '/')).toContain('/787443973538971748/bin/x64/Cyberpunk2077.exe');
    await mgr.stop();

    // 3. Tier 4 console-only -> never touches filesystem
    const r4 = resolveStubExecutable({ titleOrPackId: 'grand-theft-auto-vi', executables: [] });
    expect(r4.tier).toBe('tier4_ipc_only');
    const p4 = await new StubSafetyPolicy().evaluate('1445160676522856458', r4);
    expect(p4.allowed).toBe(false);
    expect(p4.blockReason).toBe('NO_WIN32_EXECUTABLE');

    // 4. Tier 5 guarded anti-cheat active -> blocks with ANTICHEAT_ACTIVE
    const r5 = resolveStubExecutable({
      titleOrPackId: 'valorant',
      executables: [{ name: 'VALORANT-Win64-Shipping.exe', os: 'win32', is_launcher: false }],
    });
    const p5 = await new StubSafetyPolicy({
      getRunningExecutables: async () => [],
      checkElevationMismatch: async () => false,
      getActiveAntiCheatRuntimes: async () => ['vgc'],
    }).evaluate('700136079562375258', r5);
    expect(p5.blockReason).toBe('ANTICHEAT_ACTIVE');

    // 5 & 6. EXDEV cross-volume fallback + transient EBUSY Defender lock retry
    let busyOnce = false;
    const mgrFallback = new StubProcessManager({
      stubBinaryPath: localBin,
      userDataDir: userData,
      stubsRootDir: path.join(root, 'stubs-fb'),
      retryDelaysMs: [5, 5, 5],
      fsOps: {
        link: async () => {
          const e = new Error('EXDEV') as NodeJS.ErrnoException;
          e.code = 'EXDEV';
          throw e;
        },
        copyFile: async (src, dest) => {
          if (!busyOnce) {
            busyOnce = true;
            const b = new Error('EBUSY') as NodeJS.ErrnoException;
            b.code = 'EBUSY';
            throw b;
          }
          await fsp.copyFile(src, dest);
        },
      },
    });
    const fbPath = await mgrFallback.stageExecutable('356877880938070016', 'RocketLeague.exe');
    expect(fs.existsSync(fbPath)).toBe(true);

    // 7 & 8. Real game takeover + SIGKILL crash self-cleanup < 500ms + sweepOrphanedStub
    const helper = spawn(
      process.execPath,
      [
        '-e',
        `const { spawn } = require('node:child_process'); const c = spawn(${JSON.stringify(localBin)}, [], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true }); console.log(c.pid); setInterval(() => {}, 10000);`,
      ],
      { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }
    );
    const childPid = await new Promise<number>((resolve) => {
      let buf = '';
      helper.stdout.setEncoding('utf8');
      helper.stdout.on('data', (d: string) => {
        buf += d;
        const n = Number(buf.trim());
        if (Number.isInteger(n) && n > 0) resolve(n);
      });
    });

    fs.mkdirSync(path.join(userData, 'state'), { recursive: true });
    fs.writeFileSync(
      path.join(userData, 'state', 'active-stub.json'),
      JSON.stringify({ pid: childPid, appId: '1210345678901234567', stagedExePath: localBin, startedAtMs: Date.now() })
    );

    const tKill = Date.now();
    process.kill(helper.pid!, 'SIGKILL');
    let gone = false;
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 10));
      if (!isPidAlive(childPid)) {
        gone = true;
        break;
      }
    }
    expect(gone).toBe(true);
    expect(Date.now() - tKill).toBeLessThan(500);

    await mgr.sweepOrphanedStub();
    expect(fs.existsSync(path.join(userData, 'state', 'active-stub.json'))).toBe(false);
  });
});
