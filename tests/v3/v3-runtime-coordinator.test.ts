import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StructuredLogger } from '../../src/core/logger';
import { PackRegistry } from '../../src/core/pack-registry';
import { PresenceManager } from '../../src/core/presence-manager';
import { PriorityArbitrator } from '../../src/core/priority-arbitrator';
import { V3RuntimeCoordinator } from '../../src/core/v3-runtime-coordinator';
import type { HardenedDiscordIpc } from '../../src/discord/ipc-client';
import { VisionSupervisor } from '../../src/detectors/cluster-d/vision-supervisor';
import { DiscordGameCatalog } from '../../src/games/discord-catalog';
import { LibraryStore } from '../../src/games/library-store';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v3-coord-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.useRealTimers();
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d && fs.existsSync(d)) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('V3RuntimeCoordinator End-to-End Integration & Always-On Logging', () => {
  it('routes ProcessWatcher -> Arbitrator -> PresenceManager -> IPC and logs every event to app.log', async () => {
    const dir = makeTempDir();
    const logger = new StructuredLogger(dir, { maxBuffer: 200, maxFileBytes: 1024 * 1024 });
    const store = new LibraryStore(dir, logger);
    const catalog = new DiscordGameCatalog(dir);

    const ipcPayloads: unknown[] = [];
    const mockIpc = {
      connected: false,
      clientId: null,
      pipeIndex: -1,
      connect: vi.fn().mockImplementation(async (clientId: string) => {
        mockIpc.connected = true;
        mockIpc.clientId = clientId;
        mockIpc.pipeIndex = 0;
        return { username: 'v3_tester', pipeIndex: 0 };
      }),
      setActivity: vi.fn().mockImplementation(async (payload: unknown) => {
        ipcPayloads.push(payload);
        return 12;
      }),
      disconnect: vi.fn().mockImplementation(async () => {
        mockIpc.connected = false;
      }),
      getTrace: () => [],
      on: vi.fn(),
    };

    const presence = new PresenceManager(store, {
      ipc: mockIpc as unknown as HardenedDiscordIpc,
      logger,
    });

    const registry = new PackRegistry({
      curatedPacksDir: path.join(process.cwd(), 'packs/core'),
      expansionPacksDir: path.join(process.cwd(), 'packs/expansion'),
      archetypesDir: path.join(process.cwd(), 'packs/archetypes'),
      userPacksDir: path.join(dir, 'packs'),
      logger,
    });
    registry.loadCategoryBundle('sandbox-social');

    let coordinator: V3RuntimeCoordinator | null = null;
    const arbitrator = new PriorityArbitrator({
      coalesceMs: 0,
      onPublishIpc: (payload, state) => coordinator?.handleArbitratorPublish(payload, state),
      onClearIpc: () => coordinator?.handleArbitratorClear(),
    });

    const visionSupervisor = new VisionSupervisor({
      sidecarPath: path.join(dir, 'missing-sidecar.exe'),
      userPacksDir: path.join(dir, 'packs'),
      arbitrator,
    });

    coordinator = new V3RuntimeCoordinator({
      store,
      catalog,
      packRegistry: registry,
      arbitrator,
      presence,
      visionSupervisor,
      logger,
      userPacksDir: path.join(dir, 'packs'),
      roiPacksPath: path.join(process.cwd(), 'packs/roi/core-cluster-d-rois.json'),
      startNetworkListeners: false,
      pollIntervalMs: 60_000,
      processProvider: async () => ({
        processes: [
          { exeName: 'javaw.exe', pid: 4242, windowTitle: 'Minecraft 1.21.4 - Multiplayer Nether', isFocused: true },
        ],
        elevationMismatch: false,
      }),
    });

    await coordinator.start();

    // Simulate process match snapshot
    const mcPack = registry.resolveByGameId('minecraft')!;
    await coordinator.handleProcessSnapshot({
      processes: [{ exeName: 'javaw.exe', pid: 4242, windowTitle: 'Minecraft 1.21.4 - Multiplayer Nether', isFocused: true }],
      foreground: { exeName: 'javaw.exe', pid: 4242, windowTitle: 'Minecraft 1.21.4 - Multiplayer Nether', isFocused: true },
      matchedPack: mcPack,
      matchedProcess: { exeName: 'javaw.exe', pid: 4242, windowTitle: 'Minecraft 1.21.4 - Multiplayer Nether', isFocused: true },
      elevationMismatch: false,
      scannedAt: Date.now(),
    });

    // Wait a tick for async enqueue/pushNow
    await new Promise((r) => setTimeout(r, 40));

    expect(arbitrator.getSnapshot().activeGameId).toBe('minecraft');
    expect(arbitrator.getSnapshot().activePriority).toBe('DETECTOR_TIER_C');
    expect(mockIpc.connect).toHaveBeenCalledWith(mcPack.pack.discordAppId, null);
    expect(ipcPayloads.length).toBeGreaterThanOrEqual(1);

    // Yield to Native clears IPC through PresenceManager
    arbitrator.setYieldToNative(true);
    await new Promise((r) => setTimeout(r, 30));
    expect(ipcPayloads[ipcPayloads.length - 1]).toBeNull();

    // Verify permanent JSONL disk logs contain V3 runtime, process, detector, arbitrator, and presence entries
    const diskLogs = fs
      .readFileSync(logger.getLogPath(), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { scope: string; message: string });

    const scopes = new Set(diskLogs.map((e) => e.scope));
    expect(scopes.has('v3-runtime')).toBe(true);
    expect(scopes.has('process')).toBe(true);
    expect(scopes.has('detector')).toBe(true);
    expect(scopes.has('arbitrator')).toBe(true);
    expect(scopes.has('presence')).toBe(true);
    expect(diskLogs.some((e) => e.message.includes('SET_ACTIVITY ACK'))).toBe(true);

    // Every single one of all 61 curated packs converts cleanly into SavedGame without ZodErrors
    registry.loadCategoryBundle('fps-shooters');
    registry.loadCategoryBundle('extraction-coop');
    registry.loadCategoryBundle('moba-strategy');
    registry.loadCategoryBundle('rpg-mmo-gacha');
    registry.loadCategoryBundle('crime-racing-sports');
    for (const resolved of registry.listAllPacks()) {
      expect(() => coordinator!.ensureSavedGame(resolved.pack)).not.toThrow();
    }

    await coordinator.dispose();
  });
});
