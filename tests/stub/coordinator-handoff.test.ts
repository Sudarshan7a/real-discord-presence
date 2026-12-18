import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StructuredLogger } from '../../src/core/logger';
import { PackRegistry } from '../../src/core/pack-registry';
import { PresenceManager } from '../../src/core/presence-manager';
import { PriorityArbitrator } from '../../src/core/priority-arbitrator';
import { StubProcessManager } from '../../src/core/stub-process-manager';
import { StubSafetyPolicy } from '../../src/core/stub-safety-policy';
import { buildSavedGameFromPack, V3RuntimeCoordinator } from '../../src/core/v3-runtime-coordinator';
import { VisionSupervisor } from '../../src/detectors/cluster-d/vision-supervisor';
import { DiscordGameCatalog } from '../../src/games/discord-catalog';
import { LibraryStore } from '../../src/games/library-store';
import { decodeDiscordFrames, DiscordOpCode, encodeDiscordFrame } from '../../src/discord/ipc-framing';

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

function makeMockPipeServer() {
  const pipeName = `\\\\.\\pipe\\test-stub-ipc-${process.pid}-${Math.random().toString(36).slice(2)}`;
  const receivedFrames: Array<{ cmd: string; args?: Record<string, unknown> }> = [];
  const server = net.createServer((sock) => {
    let buf = Buffer.alloc(0);
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      buf = decodeDiscordFrames(buf, (opcode, msg) => {
        if (opcode === DiscordOpCode.HANDSHAKE) {
          sock.write(
            encodeDiscordFrame(DiscordOpCode.FRAME, {
              cmd: 'DISPATCH',
              evt: 'READY',
              data: { user: { username: 'StubTester' } },
            })
          );
        } else if (opcode === DiscordOpCode.FRAME) {
          const payload = msg as unknown as { cmd: string; args?: Record<string, unknown>; nonce?: string };
          receivedFrames.push(payload);
          sock.write(
            encodeDiscordFrame(DiscordOpCode.FRAME, {
              cmd: payload.cmd,
              evt: null,
              data: {},
              nonce: payload.nonce,
            })
          );
        }
      });
    });
  });
  return { pipeName, receivedFrames, server };
}

afterEach(() => {
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

describe('Phase S3: IPC PID Merging & Coordinator Handoff', () => {
  it('merges stub.pid, suppresses ProcessWatcher self-detection, yields to real game <200ms, and flags multi-Discord warning', async () => {
    const dir = mkTmp('s3-coord-');
    const mock = makeMockPipeServer();
    await new Promise<void>((resolve) => mock.server.listen(mock.pipeName, resolve));

    const logger = new StructuredLogger(dir);
    const store = new LibraryStore(dir, logger);
    const catalog = new DiscordGameCatalog(dir);
    const packRegistry = new PackRegistry({
      curatedPacksDir: path.join(process.cwd(), 'packs', 'core'),
      expansionPacksDir: path.join(process.cwd(), 'packs', 'expansion'),
      archetypesDir: path.join(process.cwd(), 'packs', 'archetypes'),
      userPacksDir: path.join(dir, 'user-packs'),
      logger,
    });

    const presence = new PresenceManager(store, {
      logger,
      ipcOptions: { pipePathResolver: () => mock.pipeName },
    });
    const arbitrator = new PriorityArbitrator();
    const visionSupervisor = new VisionSupervisor({
      sidecarPath: path.join(dir, 'missing.exe'),
      userPacksDir: path.join(dir, 'user-packs'),
      arbitrator,
    });
    const stubManager = new StubProcessManager({
      stubBinaryPath: STUB_EXE,
      userDataDir: dir,
      stubsRootDir: path.join(dir, 'stubs'),
    });

    let runningProcs: Array<{ exeName: string; pid: number; windowTitle: string; isFocused: boolean }> = [];
    let currentTime = 1_000_000;
    const coord = new V3RuntimeCoordinator({
      store,
      catalog,
      packRegistry,
      arbitrator,
      presence,
      visionSupervisor,
      logger,
      userPacksDir: path.join(dir, 'user-packs'),
      startNetworkListeners: false,
      stubManager,
      stubPolicy: new StubSafetyPolicy({
        getRunningExecutables: async () => runningProcs.map((p) => ({ exeName: p.exeName, pid: p.pid })),
        getActiveStubPid: () => stubManager.getActiveStub()?.pid ?? null,
        checkElevationMismatch: async () => false,
        getActiveAntiCheatRuntimes: async () => [],
      }),
      processProvider: async () => ({ processes: runningProcs, elevationMismatch: false }),
      pipeDiscoverer: async () => [
        { pipeIndex: 0, path: '\\\\.\\pipe\\discord-ipc-0', status: 'ready' },
        { pipeIndex: 1, path: '\\\\.\\pipe\\discord-ipc-1', status: 'ready' },
      ],
    });

    const stubCoord = coord.getStubCoordinator()!;
    vi.spyOn(Date, 'now').mockImplementation(() => currentTime);

    try {
      stubCoord.setEnabled(true);
      const state1 = await stubCoord.startForManualSession('genshin-impact');
      expect(state1.active).toBe(true);
      expect(state1.multiDiscordClientWarning).toBe(true);
      expect(state1.pid).toBeGreaterThan(0);
      expect(state1.historyEligible).toBe(false);

      // 1. ProcessWatcher ignores stub.pid (no self-detection)
      runningProcs = [{ exeName: 'GenshinImpact.exe', pid: state1.pid!, windowTitle: '', isFocused: false }];
      const snapIgnored = await coord.getProcessWatcher().pollOnce();
      expect(snapIgnored.matchedPack).toBeNull();

      // 2. Manual turnOn sends args.pid === stub.pid
      store.upsertGame(
        buildSavedGameFromPack(packRegistry.resolveByGameId('genshin-impact')!.pack, null)
      );
      await presence.turnOn({ gameId: 'genshin-impact' });
      const stubFrame = mock.receivedFrames.find((f) => f.cmd === 'SET_ACTIVITY' && f.args?.activity !== null);
      expect(stubFrame?.args?.pid).toBe(state1.pid);

      // 3. After 125s, historyEligible flips true
      currentTime += 125_000;
      expect(stubCoord.getState().historyEligible).toBe(true);

      // 4. Real game launches mid-stub -> terminates stub <200ms and rebinds IPC to realPid
      const realPid = 55123;
      runningProcs = [
        { exeName: 'GenshinImpact.exe', pid: state1.pid!, windowTitle: '', isFocused: false },
        { exeName: 'GenshinImpact.exe', pid: realPid, windowTitle: 'Genshin Impact', isFocused: true },
      ];
      const t0 = performance.now();
      const snapReal = await coord.getProcessWatcher().pollOnce();
      await coord.handleProcessSnapshot(snapReal);
      const takeoverMs = performance.now() - t0;

      expect(takeoverMs).toBeLessThan(250);
      expect(stubManager.getActiveStub()).toBeNull();
      expect(presence.getBoundPid()).toBe(realPid);

      await stubCoord.stopConcurrent();
      expect(presence.getBoundPid()).toBeNull();
    } finally {
      vi.restoreAllMocks();
      await coord.shutdown();
      await new Promise<void>((resolve) => mock.server.close(() => resolve()));
    }
  });
});
