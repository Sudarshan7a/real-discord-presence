import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PackRegistry } from '../../src/core/pack-registry';
import { PackSearchIndex } from '../../src/core/pack-search-index';
import { UserPackWatcher } from '../../src/core/user-pack-watcher';

const ROOT = path.resolve(__dirname, '../..');
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpe-v3-61-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('V3-04: All 61 Flagship Packs, 12 Archetypes, Search Index & Privacy Guards', () => {
  it('loads all 61 curated flagship packs + 12 archetypes with unique IDs and sub-15ms alias lookups', () => {
    const registry = new PackRegistry({
      curatedPacksDir: path.join(ROOT, 'packs/core'),
      expansionPacksDir: path.join(ROOT, 'packs/expansion'),
      archetypesDir: path.join(ROOT, 'packs/archetypes'),
    });

    for (const bundleId of [
      'fps-shooters',
      'extraction-coop',
      'sandbox-social',
      'moba-strategy',
      'rpg-mmo-gacha',
      'crime-racing-sports',
    ]) {
      registry.loadCategoryBundle(bundleId);
    }

    const allPacks = registry.listAllPacks();
    expect(allPacks).toHaveLength(61);
    expect(registry.listArchetypes()).toHaveLength(12);

    const uniqueIds = new Set(allPacks.map((p) => p.pack.gameId));
    expect(uniqueIds.size).toBe(61);

    const index = new PackSearchIndex(allPacks);

    const start = performance.now();
    expect(index.search('原神')[0]?.pack.gameId).toBe('genshin-impact');
    expect(index.search('鸣潮')[0]?.pack.gameId).toBe('wuthering-waves');
    expect(index.search('발로란트')[0]?.pack.gameId).toBe('valorant');
    expect(index.search('STALCRAFT: X')[0]?.pack.gameId).toBe('stalzone');
    expect(index.search('GTA VI')[0]?.pack.gameId).toBe('grand-theft-auto-vi');
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(15);

    // Domain constraints
    const gta6 = registry.resolveByGameId('grand-theft-auto-vi')!.pack;
    expect(gta6.executables).toEqual([]);
    expect(gta6.primaryCluster).toBe('E_MANUAL_FLOW');

    const rust = registry.resolveByGameId('rust')!.pack;
    const rustSerialized = JSON.stringify(rust);
    expect(rustSerialized).not.toMatch(/serverIp|serverPort|\b\d{1,3}(?:\.\d{1,3}){3}\b/i);

    expect(registry.resolveByGameId('terraria')!.pack.primaryCluster).toBe('E_MANUAL_FLOW');
    expect(registry.resolveByGameId('elden-ring')!.pack.primaryCluster).toBe('E_MANUAL_FLOW');
    expect(registry.resolveByGameId('gta-v-fivem')!.pack.nativeRpcPolicy.defaultYieldToNative).toBe(true);
    expect(registry.resolveByGameId('rdr2-redm')!.pack.nativeRpcPolicy.defaultYieldToNative).toBe(true);
  });

  it('hot-reloads user drop-in packs via UserPackWatcher', async () => {
    const userDir = makeTempDir();
    const registry = new PackRegistry({ userPacksDir: userDir });

    let reloaded = false;
    const watcher = new UserPackWatcher(userDir, registry, {
      debounceMs: 60,
      onReload: () => {
        reloaded = true;
      },
    });
    watcher.start();

    try {
      const sample = JSON.parse(
        fs.readFileSync(path.join(ROOT, 'packs/core/petit-planet.pack.json'), 'utf8')
      ) as Record<string, unknown>;
      sample.title = 'Petit Planet HotReloaded';
      fs.writeFileSync(path.join(userDir, 'petit.json'), JSON.stringify(sample), 'utf8');

      const deadline = Date.now() + 2500;
      while (Date.now() < deadline) {
        if (reloaded || registry.resolveByGameId('petit-planet')?.tier === 'user') break;
        await new Promise((r) => setTimeout(r, 25));
      }
      expect(reloaded || registry.resolveByGameId('petit-planet')?.tier === 'user').toBe(true);
      registry.reloadFromDisk();
      expect(registry.resolveByGameId('petit-planet')?.pack.title).toBe('Petit Planet HotReloaded');
    } finally {
      watcher.stop();
    }
  });
});
