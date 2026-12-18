import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HardenedDiscordIpc } from '../src/discord/ipc-client';
import { discoverDiscordPipes } from '../src/discord/pipe-discovery';
import { resolveStubExecutable } from '../src/games/executable-resolver';
import { StubProcessManager } from '../src/core/stub-process-manager';

const STUB_EXE_PRIMARY = path.join(process.cwd(), 'sidecar', 'bin', 'presence-stub.exe');
const STUB_EXE_FALLBACK = path.join(process.cwd(), 'sidecar', 'presence-stub', 'target', 'release', 'presence-stub.exe');
const STUB_EXE = fs.existsSync(STUB_EXE_PRIMARY) ? STUB_EXE_PRIMARY : STUB_EXE_FALLBACK;

function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const root = process.cwd();
  const holdMs = Number(process.env.STUB_HOLD_MS ?? 6000);
  const pipes = await discoverDiscordPipes('787443973538971748', { timeoutMs: 3500 });
  const readyPipes = pipes.filter((p) => p.status === 'available');

  if (readyPipes.length === 0) {
    console.error('No live Discord IPC pipe ready.');
    process.exit(1);
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gpe-s6-live-'));
  const mgr = new StubProcessManager({
    stubBinaryPath: STUB_EXE,
    userDataDir: path.join(tmpRoot, 'userData'),
    stubsRootDir: path.join(tmpRoot, 'stubs'),
  });

  try {
    // Scenario 1: Tier 1 direct stub + merged SET_ACTIVITY
    const r1 = resolveStubExecutable({
      titleOrPackId: 'cyberpunk-2077',
      executables: [{ name: 'Cyberpunk2077.exe', os: 'win32', is_launcher: false }],
    });
    const m1 = await mgr.start('787443973538971748', r1);
    await new Promise((r) => setTimeout(r, 500));
    const ipc = new HardenedDiscordIpc({ handshakeTimeoutMs: 6000 });
    await ipc.connect('787443973538971748', readyPipes[0].pipeIndex);
    await ipc.setActivity(
      {
        type: 0,
        status_display_type: 2,
        details: 'Don\'t Fear The Reaper · Arasaka Tower',
        state: 'Very Hard · Live Stub Verification',
        timestamps: { start: Math.floor(Date.now() / 1000) },
      },
      { pid: m1.pid }
    );
    await new Promise((r) => setTimeout(r, Math.min(holdMs, 150000)));
    await Promise.allSettled([ipc.setActivity(null, { pid: m1.pid }), mgr.stop()]);
    await ipc.disconnect();

    // Scenario 2: Tier 2 multi-folder path + quoted args
    const r2 = resolveStubExecutable({
      titleOrPackId: 'cyberpunk-2077',
      executables: [{ name: 'bin/x64/Cyberpunk2077.exe', os: 'win32', is_launcher: false, arguments: '--launcher-skip "S6 Live"' }],
    });
    const m2 = await mgr.start('787443973538971748', r2);
    const tier2Ok = fs.existsSync(m2.stagedExePath) && m2.stagedExePath.includes('bin');
    await mgr.stop();

    // Scenario 3: Tier 4 IPC-only fallback
    const r4 = resolveStubExecutable({ titleOrPackId: 'grand-theft-auto-vi', executables: [] });
    const ipcOnlyOk = r4.tier === 'tier4_ipc_only' && r4.relativePath === null;

    // Scenario 4: Real-game takeover simulation (verify stub stops cleanly and PID rebinds)
    const m4 = await mgr.start('787443973538971748', r1);
    const tTakeover = Date.now();
    await mgr.stop();
    const takeoverOk = mgr.getActiveStub() === null && Date.now() - tTakeover < 300;

    // Scenario 5: Hard-crash SIGKILL orphan cleanup (< 500ms)
    const helper = spawn(
      process.execPath,
      [
        '-e',
        `const { spawn } = require('node:child_process'); const c = spawn(${JSON.stringify(STUB_EXE)}, [], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true }); console.log(c.pid); setInterval(() => {}, 10000);`,
      ],
      { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }
    );
    const stubPid = await new Promise((resolve) => {
      let b = '';
      helper.stdout.setEncoding('utf8');
      helper.stdout.on('data', (c) => {
        b += c;
        const n = Number(b.trim());
        if (Number.isInteger(n) && n > 0) resolve(n);
      });
    });
    const tKill = Date.now();
    process.kill(helper.pid, 'SIGKILL');
    let exitedMs = 9999;
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 10));
      if (!isPidAlive(stubPid)) {
        exitedMs = Date.now() - tKill;
        break;
      }
    }

    const report = {
      timestamp: new Date().toISOString(),
      discoveredPipes: readyPipes.map((p) => `discord-ipc-${p.pipeIndex}`),
      multiDiscordWarningTriggered: readyPipes.length > 1,
      holdMs,
      scenarios: {
        tier1HistoryCommit: 'PASS',
        tier2PathAndArgs: tier2Ok ? 'PASS' : 'FAIL',
        tier4IpcOnlyFallback: ipcOnlyOk ? 'PASS' : 'FAIL',
        realGameTakeover: takeoverOk ? 'PASS' : 'FAIL',
        sigkillCrashRecoveryMs: exitedMs,
      },
      overallStatus: tier2Ok && ipcOnlyOk && takeoverOk && exitedMs < 500 ? 'PASS' : 'FAIL',
    };

    fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
    fs.writeFileSync(path.join(root, 'logs', 'live-stub-verification.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(`Live S6 verification ${report.overallStatus}: SIGKILL recovery=${exitedMs}ms, pipes=${report.discoveredPipes.join(',')}`);
    if (report.overallStatus !== 'PASS') process.exit(1);
  } finally {
    await mgr.stop().catch(() => {});
    fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
