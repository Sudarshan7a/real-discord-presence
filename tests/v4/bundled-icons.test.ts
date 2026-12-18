import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DossierRegistry } from '../../src/core/dossier-registry';
import { PackRegistry } from '../../src/core/pack-registry';
import {
  resolveActivityAssetUrl,
  resolveGameIconUrl,
} from '../../src/shared/bundled-icons';

const ROOT = path.resolve(__dirname, '../..');

describe('Bundled Discord Icons & Activity Asset Resolution', () => {
  it('resolves strict Discord CDN HTTPS icons for every one of the 61 curated packs', () => {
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

    const packs = registry.listAllPacks();
    expect(packs).toHaveLength(61);

    for (const { pack } of packs) {
      const iconUrl = resolveGameIconUrl(pack.gameId, pack.discordAppId);
      expect(iconUrl, `Missing bundled icon for pack ${pack.gameId} (${pack.discordAppId})`).toBeTruthy();
      expect(iconUrl).toMatch(/^https:\/\/cdn\.discordapp\.com\/app-icons\//);
    }
  });

  it('resolves strict Discord CDN HTTPS icons for every one of the 63 V4 dossiers', () => {
    const dossiers = DossierRegistry.fromCompiledFile(path.join(ROOT, 'src/generated/v4-dossiers.json'));
    expect(dossiers.size()).toBe(63);

    for (const dossier of dossiers.listAll()) {
      const iconUrl = resolveGameIconUrl(dossier.packId, dossier.appId);
      expect(iconUrl, `Missing bundled icon for dossier ${dossier.packId} (${dossier.appId})`).toBeTruthy();
      expect(iconUrl).toMatch(/^https:\/\/cdn\.discordapp\.com\/app-icons\//);
    }
  });

  it('resolves portal asset keys and falls back cleanly when asset key is unuploaded', () => {
    const leagueSummonerRift = resolveActivityAssetUrl(
      'sr_logo',
      '356869127241072640',
      undefined,
      'https://cdn.discordapp.com/app-icons/356869127241072640/fallback.png'
    );
    expect(leagueSummonerRift).toBe(
      'https://cdn.discordapp.com/app-assets/356869127241072640/920454962151043132.png'
    );

    const dynamicMap = new Map([['custom_key', 'https://cdn.discordapp.com/app-assets/1/2.png']]);
    expect(resolveActivityAssetUrl('custom_key', '1', dynamicMap)).toBe(
      'https://cdn.discordapp.com/app-assets/1/2.png'
    );

    const unuploadedKeyFallback = resolveActivityAssetUrl(
      'valorant_cover',
      '700136079562375258',
      undefined,
      resolveGameIconUrl('valorant', '700136079562375258')
    );
    expect(unuploadedKeyFallback).toBe(
      'https://cdn.discordapp.com/app-icons/700136079562375258/e55fc8259df1548328f977d302779ab7.png?size=256'
    );
  });

  it('maps corrected packs and dossiers to verified Discord App IDs rather than wrong-game IDs', () => {
    const registry = new PackRegistry({
      curatedPacksDir: path.join(ROOT, 'packs/core'),
      expansionPacksDir: path.join(ROOT, 'packs/expansion'),
      archetypesDir: path.join(ROOT, 'packs/archetypes'),
    });
    registry.loadCategoryBundle('fps-shooters');
    registry.loadCategoryBundle('crime-racing-sports');
    registry.loadCategoryBundle('moba-strategy');
    registry.loadCategoryBundle('sandbox-social');
    registry.loadCategoryBundle('extraction-coop');

    expect(registry.resolveByGameId('call-of-duty')?.pack.discordAppId).toBe('1539812812854132867');
    expect(registry.resolveByGameId('forza-horizon-6')?.pack.discordAppId).toBe('1445163122284429375');
    expect(registry.resolveByGameId('gta-v-fivem')?.pack.discordAppId).toBe('1402418714716143646');
    expect(registry.resolveByGameId('league-of-legends')?.pack.discordAppId).toBe('1402418696126992445');
    expect(registry.resolveByGameId('minecraft')?.pack.discordAppId).toBe('1402418491272986635');
    expect(registry.resolveByGameId('among-us')?.pack.discordAppId).toBe('1402418440685486130');

    const dossiers = DossierRegistry.fromCompiledFile(path.join(ROOT, 'src/generated/v4-dossiers.json'));
    expect(dossiers.getByPackId('call-of-duty-warzone')?.appId).toBe('1500967742772215959');
    expect(dossiers.getByPackId('chess-desktop')?.appId).toBe('1440130993343168602');
    expect(dossiers.getByPackId('gta-v-fivem')?.appId).toBe('1402418714716143646');
    expect(dossiers.getByPackId('osu')?.appId).toBe('1402418239342120960');
  });
});
