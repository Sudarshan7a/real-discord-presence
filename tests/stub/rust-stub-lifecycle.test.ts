import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const STUB_RELEASE_EXE = path.join(
  process.cwd(),
  'sidecar',
  'presence-stub',
  'target',
  'release',
  'presence-stub.exe'
);

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe('Phase S1: Rust presence-stub.exe Lifecycle', () => {
  it('stays alive with quoted CLI args, exits <200ms on stdin.end(), and exits <500ms on parent SIGKILL', async () => {
    expect(fs.existsSync(STUB_RELEASE_EXE)).toBe(true);
    const stat = fs.statSync(STUB_RELEASE_EXE);
    expect(stat.size).toBeGreaterThan(50_000);
    expect(stat.size).toBeLessThan(1_000_000);

    // 1. Direct spawn + stdin.end() < 200ms
    const child = spawn(STUB_RELEASE_EXE, ['--game', 'Cyberpunk 2077', '-dx12'], {
      stdio: ['pipe', 'ignore', 'ignore'],
      windowsHide: true,
      shell: false,
    });
    expect(child.pid).toBeGreaterThan(0);

    await new Promise((r) => setTimeout(r, 80));
    expect(isPidAlive(child.pid!)).toBe(true);

    const t0 = Date.now();
    const exitCode = await new Promise<number | null>((resolve) => {
      child.once('exit', (code) => resolve(code));
      child.stdin.end();
    });
    const elapsedMs = Date.now() - t0;
    expect(exitCode).toBe(0);
    expect(elapsedMs).toBeLessThan(200);

    // 2. Parent SIGKILL orphan test (< 500ms)
    const helperCode = `
      const { spawn } = require('node:child_process');
      const p = spawn(${JSON.stringify(STUB_RELEASE_EXE)}, [], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true, shell: false });
      process.stdout.write(String(p.pid) + '\\n');
      setInterval(() => {}, 10000);
    `;
    const parent = spawn(process.execPath, ['-e', helperCode], {
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
      shell: false,
    });

    const stubPid = await new Promise<number>((resolve, reject) => {
      let buf = '';
      parent.stdout.setEncoding('utf8');
      parent.stdout.on('data', (chunk: string) => {
        buf += chunk;
        const n = Number(buf.trim());
        if (Number.isInteger(n) && n > 0) resolve(n);
      });
      parent.once('error', reject);
    });

    expect(isPidAlive(stubPid)).toBe(true);
    const killStart = Date.now();
    process.kill(parent.pid!, 'SIGKILL');

    let alive = true;
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 10));
      if (!isPidAlive(stubPid)) {
        alive = false;
        break;
      }
    }
    const crashElapsed = Date.now() - killStart;
    expect(alive).toBe(false);
    expect(crashElapsed).toBeLessThan(500);
  });
});
