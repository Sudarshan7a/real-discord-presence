import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { composeActivity } from '../../src/shared/activity-composer';
import { PackRegistry } from '../../src/core/pack-registry';
import { GameActivityPack, GameActivityPackSchema } from '../../src/shared/pack-schema';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpe-v3-pack-'));
  tempDirs.push(dir);
  return dir;
}

function makeFixturePack(overrides: Partial<GameActivityPack> = {}): GameActivityPack {
  return {
    packVersion: '3.0.0',
    gameId: 'genshin-impact',
    title: 'Genshin Impact',
    aliases: { cn: ['原神'], short: ['Genshin'] },
    discordAppId: '762434991303950386',
    executables: ['GenshinImpact.exe'],
    nativeRpcPolicy: { hasNativeRpc: false, defaultYieldToNative: true, missingFields: [] },
    antiCheat: { name: 'HoYoverse', kernelLevel: true, warnings: [] },
    primaryCluster: 'D_PASSIVE_OCR',
    activities: [
      {
        id: 'stygian-onslaught',
        category: 'endgame',
        label: 'Stygian Onslaught',
        detailsTemplate: 'Stygian Onslaught · {{difficulty}} · {{floor}}',
        stateTemplate: '{{region}} · {{rank}}',
        statusDisplayType: 2,
        socialPillars: ['Flex', 'LFG'],
        slots: {
          difficulty: {
            id: 'difficulty',
            label: 'Difficulty',
            options: ['Menacing IV', 'Fearless V', 'Dire VI'],
            defaultValue: 'Menacing IV',
          },
          floor: {
            id: 'floor',
            label: 'Stage',
            options: ['Stage 1', 'Stage 2', 'Stage 3'],
            defaultValue: 'Stage 1',
          },
          region: {
            id: 'region',
            label: 'Server',
            options: ['Asia', 'America', 'Europe'],
            defaultValue: 'Asia',
          },
          rank: {
            id: 'rank',
            label: 'Adventure Rank',
            options: ['AR 60', 'AR 58'],
            defaultValue: 'AR 60',
          },
        },
        party: {
          defaultCurrent: 2,
          max: 4,
          soloRequiredOptions: ['Fearless V', 'Dire VI'],
        },
        timestampPolicy: 'activity',
        assets: {
          largeImage: 'https://cdn.example.com/genshin-anim.webp',
          largeText: 'Teyvat',
          smallImage: 'badge_endgame',
          smallText: 'Endgame',
        },
        urls: {
          detailsUrl: 'https://genshin.hoyoverse.com/',
          stateUrl: 'https://act.hoyolab.com/',
        },
      },
    ],
    sessionFlows: [],
    ...overrides,
  };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('V3 PackSchema, PackRegistry & ActivityComposer', () => {
  it('enforces strict https:// URLs and rejects javascript:/file:/http: schemes', () => {
    const badPack = makeFixturePack();
    badPack.activities[0]!.urls = { detailsUrl: 'javascript:alert(1)' };
    expect(() => GameActivityPackSchema.parse(badPack)).toThrow();

    const fileAssetPack = makeFixturePack();
    fileAssetPack.activities[0]!.assets.largeImage = 'file:///C:/secret.png';
    expect(() => GameActivityPackSchema.parse(fileAssetPack)).toThrow();

    expect(() => GameActivityPackSchema.parse(makeFixturePack())).not.toThrow();
  });

  it('resolves 3-tier precedence (user > curated > archetype) and survives corrupt user JSON', () => {
    const userDir = makeTempDir();
    const warnings: string[] = [];

    fs.writeFileSync(path.join(userDir, 'corrupt.json'), '{ broken json !!!', 'utf8');
    fs.writeFileSync(
      path.join(userDir, 'genshin-override.json'),
      JSON.stringify(makeFixturePack({ title: 'Genshin User Override' })),
      'utf8'
    );

    const archetype = makeFixturePack({
      gameId: 'archetype-rpg',
      title: 'Action RPG',
      genre: 'action-rpg',
      executables: [],
    });

    const registry = new PackRegistry({
      userPacksDir: userDir,
      curatedPacks: [makeFixturePack({ title: 'Genshin Curated' })],
      archetypePacks: [archetype],
      onWarning: (msg) => warnings.push(msg),
    });

    expect(warnings).toHaveLength(1);

    const byId = registry.resolveByGameId('genshin-impact');
    expect(byId?.tier).toBe('user');
    expect(byId?.pack.title).toBe('Genshin User Override');

    const byExe = registry.resolveByExecutable('C:\\Games\\genshinimpact.exe');
    expect(byExe?.tier).toBe('user');

    const fallback = registry.resolveWithFallback({ executable: 'unknown.exe', genre: 'action-rpg' });
    expect(fallback?.tier).toBe('archetype');
    expect(fallback?.pack.gameId).toBe('archetype-rpg');
  });

  it('interpolates {{slots}}, collapses double separators, and enforces Discord string bounds', () => {
    const pack = makeFixturePack();
    pack.activities[0]!.detailsTemplate = 'Mode · {{floor}} · · {{missingSlot}} ·';
    pack.activities[0]!.stateTemplate = 'X';

    const composed = composeActivity({
      pack,
      activityId: 'stygian-onslaught',
      slotOverrides: { floor: '' },
    });

    expect(composed.payload.details).toBe('Mode');
    expect(composed.payload.state).toBe('X ');

    // Truncation at 128 chars (125 + '...')
    pack.activities[0]!.detailsTemplate = 'A'.repeat(160);
    const longOut = composeActivity({ pack, activityId: 'stygian-onslaught' });
    expect(longOut.payload.details?.length).toBe(128);
    expect(longOut.payload.details?.endsWith('...')).toBe(true);
  });

  it('enforces soloRequiredOptions party lock and emits status_display_type, URLs, and external WebP assets', () => {
    const pack = makeFixturePack();

    const coop = composeActivity({
      pack,
      activityId: 'stygian-onslaught',
      slotOverrides: { difficulty: 'Menacing IV' },
    });
    expect(coop.soloLocked).toBe(false);
    expect(coop.payload.party?.size).toEqual([2, 4]);
    expect(coop.payload.status_display_type).toBe(2);
    expect(coop.payload.details_url).toBe('https://genshin.hoyoverse.com/');
    expect(coop.payload.assets?.large_image).toBe('https://cdn.example.com/genshin-anim.webp');

    const solo = composeActivity({
      pack,
      activityId: 'stygian-onslaught',
      slotOverrides: { difficulty: 'Dire VI' },
    });
    expect(solo.soloLocked).toBe(true);
    expect(solo.payload.party).toBeUndefined();
  });
});
