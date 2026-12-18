import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DossierRegistry } from '../../src/core/dossier-registry';
import { StructuredLogger } from '../../src/core/logger';
import { PackRegistry } from '../../src/core/pack-registry';
import { PresenceManager } from '../../src/core/presence-manager';
import { PriorityArbitrator } from '../../src/core/priority-arbitrator';
import { StubCoordinator } from '../../src/core/stub-coordinator';
import { StubProcessManager } from '../../src/core/stub-process-manager';
import { V3RuntimeCoordinator } from '../../src/core/v3-runtime-coordinator';
import { VisionSupervisor } from '../../src/detectors/cluster-d/vision-supervisor';
import type { HardenedDiscordIpc } from '../../src/discord/ipc-client';
import { DiscordGameCatalog } from '../../src/games/discord-catalog';
import { LibraryStore } from '../../src/games/library-store';
import { resolveActivePack } from '../../src/renderer/features/library/resolveActivePack';
import {
  repairDiscordAppId,
  resolveGameIconUrl,
} from '../../src/shared/bundled-icons';
import {
  DISCORD_METADATA_BY_APP_ID,
  getDiscordMetadata,
} from '../../src/shared/discord-game-metadata';
import { dossierToActivityPack, savedGameToActivityPack } from '../../src/shared/pack-fallback';
import { GameActivityPackSchema } from '../../src/shared/pack-schema';
import { ProcessWatcher } from '../../src/core/process-watcher';
import { createPresenceBridgeAdapter } from '../../electron/main/ipc-bridge-handlers';
import type { ConsoleBridgeDriver } from '../../src/core/console-bridge-driver';
import type { ConsoleBridgeServer } from '../../src/core/console-bridge-server';

const tempDirs: string[] = [];

function mkTmp(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

function loadPackRegistry(userPacksDir: string): PackRegistry {
  const registry = new PackRegistry({
    curatedPacksDir: path.join(process.cwd(), 'packs', 'core'),
    expansionPacksDir: path.join(process.cwd(), 'packs', 'expansion'),
    archetypesDir: path.join(process.cwd(), 'packs', 'archetypes'),
    userPacksDir,
  });
  for (const bundle of [
    'fps-shooters',
    'extraction-coop',
    'moba-strategy',
    'rpg-mmo-gacha',
    'crime-racing-sports',
    'sandbox-social',
  ]) {
    registry.loadCategoryBundle(bundle);
  }
  return registry;
}

describe('Game Integrity, Canonical IDs, Exes, Icons & Non-Pack Fallback', () => {
  it('validates all 61 packs + 63 dossiers have live non-deprecated Discord IDs, icons, matching titles, and valid exes', () => {
    const dir = mkTmp('gpe-integrity-');
    const packRegistry = loadPackRegistry(dir);
    const dossierRegistry = DossierRegistry.fromCompiledFile(
      path.join(process.cwd(), 'src', 'generated', 'v4-dossiers.json')
    );

    const packs = packRegistry.listAllPacks().map((r) => r.pack);
    const dossiers = dossierRegistry.listAll();
    expect(packs).toHaveLength(61);
    expect(dossiers).toHaveLength(63);

    for (const pack of packs) {
      expect(repairDiscordAppId(pack.discordAppId)).toBe(pack.discordAppId);
      const meta = getDiscordMetadata(pack.gameId, pack.discordAppId);
      expect(meta).not.toBeNull();
      expect(DISCORD_METADATA_BY_APP_ID.has(pack.discordAppId)).toBe(true);
      const icon = resolveGameIconUrl(pack.gameId, pack.discordAppId);
      expect(icon).toMatch(new RegExp(`^https://cdn\\.discordapp\\.com/app-icons/${pack.discordAppId}/`));
      if (pack.gameId !== 'grand-theft-auto-vi') {
        expect(pack.executables.length).toBeGreaterThanOrEqual(1);
      }

      const matchingDossier = dossierRegistry.getByPackId(pack.gameId);
      if (matchingDossier) {
        expect(matchingDossier.appId).toBe(pack.discordAppId);
        expect(matchingDossier.title).toBe(pack.title);
      }
    }

    for (const dossier of dossiers) {
      expect(repairDiscordAppId(dossier.appId)).toBe(dossier.appId);
      expect(dossier.processNames.length).toBeGreaterThanOrEqual(1);
      const meta = getDiscordMetadata(dossier.packId, dossier.appId);
      expect(meta).not.toBeNull();
      const icon = resolveGameIconUrl(dossier.packId, dossier.appId);
      expect(icon).toMatch(new RegExp(`^https://cdn\\.discordapp\\.com/app-icons/${dossier.appId}/`));

      const converted = dossierToActivityPack(dossier);
      expect(GameActivityPackSchema.safeParse(converted).success).toBe(true);
    }

    const tft = dossierRegistry.getByPackId('teamfight-tactics')!;
    expect(tft.appId).toBe('1549082450502623313');
    expect(tft.processNames).toContain('TFTClient-Win64-Shipping.exe');
  });

  it('repairs deprecated app IDs and broken CDN URLs while preserving custom URLs', () => {
    expect(repairDiscordAppId('1544195652903247973')).toBe('1549082450502623313');
    expect(
      resolveGameIconUrl(
        'teamfight-tactics',
        '1544195652903247973',
        'https://cdn.discordapp.com/app-icons/1544195652903247973/d3565d3ac6d570e99928b1a3f1c02d04.png?size=256'
      )
    ).toBe('https://cdn.discordapp.com/app-icons/1549082450502623313/da1e6670ec826300ad3dc50157a6ba16.png?size=256');

    expect(
      resolveGameIconUrl('custom-1', '123456789012345678', 'https://example.com/custom-cover.png')
    ).toBe('https://example.com/custom-cover.png');
  });

  it('never falls back to packs[0] in resolveActivePack when a catalog or custom game is selected', () => {
    const dir = mkTmp('gpe-resolve-pack-');
    const packs = loadPackRegistry(dir).listAllPacks().map((r) => r.pack);

    const catalogSaved = {
      id: 'saved-cat-bg3-copy',
      clientId: '999999999999999999',
      name: 'Indie Mystery',
      defaultActivityType: 0 as const,
      defaultStatusDisplayType: 2 as const,
      iconUrl: 'https://cdn.discordapp.com/app-icons/999999999999999999/abc.png',
      source: 'catalog' as const,
      tags: [],
      enabled: true,
      pinned: false,
      presets: [{ id: 'p1', label: 'Chapter 1', details: 'Exploring Cave', state: 'Solo' }],
    };

    const resolvedSaved = resolveActivePack({
      selectedGameId: catalogSaved.id,
      activeGameId: null,
      packs,
      games: [catalogSaved],
    });
    expect(resolvedSaved.pack?.gameId).toBe(catalogSaved.id);
    expect(resolvedSaved.pack?.title).toBe('Indie Mystery');
    expect(resolvedSaved.pack?.discordAppId).toBe('999999999999999999');

    const unsavedCatalog = resolveActivePack({
      selectedGameId: '888888888888888888',
      activeGameId: null,
      packs,
      games: [],
      catalogResults: [
        {
          id: '888888888888888888',
          name: 'Silksong Demo',
          aliases: [],
          iconUrl: null,
        },
      ],
    });
    expect(unsavedCatalog.pack?.gameId).toBe('888888888888888888');
    expect(unsavedCatalog.pack?.title).toBe('Silksong Demo');

    const validPack = savedGameToActivityPack(catalogSaved);
    expect(GameActivityPackSchema.safeParse(validPack).success).toBe(true);
  });

  it('repairs stale persisted library.json entries on load and resolves dossier + catalog games in runtime/stub/bridge', async () => {
    const dir = mkTmp('gpe-repair-');
    fs.writeFileSync(
      path.join(dir, 'library.json'),
      JSON.stringify({
        schemaVersion: 2,
        data: [
          {
            id: 'teamfight-tactics',
            clientId: '1544195652903247973',
            name: 'Teamfight Tactics',
            defaultActivityType: 0,
            defaultStatusDisplayType: 2,
            iconUrl: null,
            source: 'catalog',
            tags: [],
            enabled: true,
            pinned: false,
            presets: [{ id: 'default', label: 'Ranked', details: 'Ranked TFT', state: 'In Lobby' }],
          },
        ],
      }),
      'utf8'
    );

    const logger = new StructuredLogger(dir);
    const store = new LibraryStore(dir, logger);
    const repairedTft = store.getById('teamfight-tactics');
    expect(repairedTft?.clientId).toBe('1549082450502623313');
    expect(repairedTft?.iconUrl).toBe(
      'https://cdn.discordapp.com/app-icons/1549082450502623313/da1e6670ec826300ad3dc50157a6ba16.png?size=256'
    );

    const catalog = new DiscordGameCatalog(dir);
    catalog.setGamesForTesting([]);
    const packRegistry = loadPackRegistry(path.join(dir, 'packs'));
    const dossierRegistry = DossierRegistry.fromCompiledFile(
      path.join(process.cwd(), 'src', 'generated', 'v4-dossiers.json')
    );

    const mockIpc = {
      connected: false,
      clientId: null,
      pipeIndex: -1,
      connect: vi.fn().mockResolvedValue({ username: 'tester', pipeIndex: 0 }),
      setActivity: vi.fn().mockResolvedValue(8),
      disconnect: vi.fn().mockResolvedValue(undefined),
      getTrace: () => [],
      on: vi.fn(),
    };
    const presence = new PresenceManager(store, {
      ipc: mockIpc as unknown as HardenedDiscordIpc,
      logger,
    });
    const arbitrator = new PriorityArbitrator({ coalesceMs: 0 });
    const coordinator = new V3RuntimeCoordinator({
      store,
      catalog,
      packRegistry,
      dossierRegistry,
      arbitrator,
      presence,
      visionSupervisor: new VisionSupervisor({
        sidecarPath: path.join(dir, 'missing.exe'),
        userPacksDir: path.join(dir, 'packs'),
        arbitrator,
      }),
      logger,
      userPacksDir: path.join(dir, 'packs'),
      startNetworkListeners: false,
    });

    // Dossier-only game resolves via coordinator with valid icon + publishes cleanly
    const twoXko = coordinator.resolvePackOrFallback('2xko');
    expect(twoXko).not.toBeNull();
    const saved2xko = coordinator.ensureSavedGame(twoXko!);
    expect(saved2xko.iconUrl).toMatch(/^https:\/\/cdn\.discordapp\.com\/app-icons\/1417993715611467826\//);

    // Offline StubCoordinator inspects dossier-only game & relative win32 subpaths
    const stubCoord = new StubCoordinator({
      store,
      catalog,
      packRegistry,
      dossierRegistry,
      presence,
      processWatcher: new ProcessWatcher(packRegistry),
      stubManager: new StubProcessManager({ stubBinaryPath: path.join(dir, 'stub.exe'), userDataDir: dir }),
      logger,
    });
    const inspected2xko = stubCoord.inspectForApp('2xko');
    expect(inspected2xko.resolved.tier).toBe('tier5_anticheat_guarded');
    expect(
      inspected2xko.resolved.candidates.map((c) => c.relativePath)
    ).toContain('2xko/live/lion/binaries/win64/lion-win64-shipping.exe');

    const inspectedFinals = stubCoord.inspectForApp('the-finals');
    expect(inspectedFinals.resolved.tier).toBe('tier2_path_or_args');
    expect(
      inspectedFinals.resolved.candidates.map((c) => c.relativePath)
    ).toContain('win64/discovery.exe');

    // ConsoleBridge adapter sends canonical Discord name ("Overwatch") & repaired TFT ID offline
    const launchedFrames: Array<{ game: unknown }> = [];
    const bridgeAdapter = createPresenceBridgeAdapter({
      server: { isConnected: () => true } as unknown as ConsoleBridgeServer,
      driver: {
        start: vi.fn().mockImplementation(async (game: unknown) => {
          launchedFrames.push({ game });
          return { ok: true };
        }),
        syncActivity: vi.fn().mockResolvedValue({ ok: true }),
        stop: vi.fn().mockResolvedValue({ ok: true }),
      } as unknown as ConsoleBridgeDriver,
      catalog,
      packRegistry,
      dossierRegistry,
    });

    await bridgeAdapter.publish(
      repairedTft!,
      { type: 0, details: 'Stage 4-2', state: 'Top 4 Push' },
      {} as never
    );
    const ow2Saved = store.addCustomGame({
      name: 'Overwatch 2',
      clientId: '356875221078245376',
      source: 'catalog',
      details: 'Competitive',
      state: "King's Row",
    });
    await bridgeAdapter.publish(
      ow2Saved,
      { type: 0, details: 'Competitive', state: "King's Row" },
      {} as never
    );

    const tftSent = launchedFrames[0]!.game as { applicationId: string; name: string; relativePath: string };
    expect(tftSent.applicationId).toBe('1549082450502623313');
    expect(tftSent.name).toBe('Teamfight Tactics');
    expect(tftSent.relativePath).toBe('tftclient-win64-shipping.exe');

    const ow2Sent = launchedFrames[1]!.game as { applicationId: string; name: string; steamAppId: string | null };
    expect(ow2Sent.applicationId).toBe('356875221078245376');
    expect(ow2Sent.name).toBe('Overwatch');
    expect(ow2Sent.steamAppId).toBe('2357570');

    await coordinator.dispose();
  });
});
