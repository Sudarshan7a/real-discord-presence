import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildDebugBundle } from '../src/core/debug-bundle';
import { parseCrpXml } from '../src/games/crp-importer';
import { LibraryStore } from '../src/games/library-store';
import { AppSettingsSchema } from '../src/games/schema';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpe-v26-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('parseCrpXml', () => {
  it('converts a valid CustomRP .crp XML file into a V2 SavedGame with assets and buttons', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<CustomRP>
  <ID>1247227126416146462</ID>
  <Details>Solaris-3 &amp; Beyond</Details>
  <State>Co-op Bosses</State>
  <LargeKey>wuwa_cover</LargeKey>
  <LargeText>Wuthering Waves</LargeText>
  <SmallKey>badge_pc</SmallKey>
  <SmallText>Playing on PC</SmallText>
  <Button1Text>Watch Stream</Button1Text>
  <Button1URL>https://twitch.tv/example</Button1URL>
  <Button2Text>Discord</Button2Text>
  <Button2URL>https://discord.gg/example</Button2URL>
  <Type>3</Type>
</CustomRP>`;

    const parsed = parseCrpXml(xml, 'wuwa.crp');
    expect(parsed.clientId).toBe('1247227126416146462');
    expect(parsed.name).toBe('Wuthering Waves');
    expect(parsed.defaultActivityType).toBe(3);
    expect(parsed.iconUrl).toBe('wuwa_cover');
    expect(parsed.smallImage).toBe('badge_pc');
    expect(parsed.smallText).toBe('Playing on PC');
    expect(parsed.presets[0]?.details).toBe('Solaris-3 & Beyond');
    expect(parsed.buttons).toHaveLength(2);
    expect(parsed.buttons?.[0]?.label).toBe('Watch Stream');
  });

  it('rejects empty or invalid .crp XML cleanly with a descriptive error', () => {
    expect(() => parseCrpXml('')).toThrow(/empty or not valid XML/i);
    expect(() => parseCrpXml('<CustomRP><ID>not-digits</ID></CustomRP>')).toThrow(
      /Application <ID>/i
    );
  });
});

describe('buildDebugBundle', () => {
  it('redacts Windows user home paths and omits templateVars', () => {
    const settings = AppSettingsSchema.parse({
      templateVars: { region: 'SEA', rank: 'SecretRank' },
    });

    const bundle = buildDebugBundle({
      appVersion: '2.0.0',
      electronVersion: '33.4.11',
      catalog: { totalGames: 19000, updatedAt: 1000, loading: false },
      session: {
        status: 'error',
        pauseReason: 'none',
        activeGameId: null,
        activeGameName: null,
        activePresetId: null,
        pipeIndex: -1,
        lastAckMs: null,
        activityType: 0,
        statusDisplayType: 0,
        details: '',
        state: '',
        timerMode: 'elapsed',
        offsetMinutes: 0,
        countdownMinutes: 25,
        startTimestamp: null,
        endTimestamp: null,
        rateLimitUntil: null,
        autoRotate: false,
        autoRotateMinutes: 3,
        errorMessage: 'Failed reading C:\\Users\\Sudupa\\AppData\\Roaming\\gpe\\library.json',
      },
      settings,
      recentIpcFrames: [],
      recentLogs: [
        {
          at: 1000,
          level: 'info',
          scope: 'main',
          message: 'Opened C:\\Users\\Sudupa\\Documents\\pack.json',
          meta: { file: 'C:\\Users\\Sudupa\\logs\\app.log' },
        },
      ],
    });

    expect((bundle.settingsRedacted as Record<string, unknown>).templateVars).toBeUndefined();
    expect(bundle.session.errorMessage).not.toContain('Sudupa');
    expect(bundle.session.errorMessage).toContain('<USER_HOME>');
    expect(bundle.recentLogs[0]?.message).toContain('<USER_HOME>');
    expect(bundle.recentLogs[0]?.meta?.file).toContain('<USER_HOME>');
  });
});

describe('Game Pack export/import round-trip', () => {
  it('preserves all V2 fields across exportGamePack and importGamePack', () => {
    const dirA = makeTempDir();
    const dirB = makeTempDir();
    const storeA = new LibraryStore(dirA);
    const created = storeA.addCustomGame({
      name: 'Pack Test',
      clientId: '1555078804370890823',
      details: 'Exploring',
      state: 'Co-op',
      defaultActivityType: 2,
      defaultStatusDisplayType: 2,
      smallImage: 'badge_pc',
      smallText: 'PC',
      regionTag: 'JP',
      tags: ['RPG', 'Music'],
    });
    storeA.updateGame(created.id, {
      buttons: [{ label: 'Site', url: 'https://example.com' }],
    });

    const packJson = storeA.exportGamePack([created.id]);
    const parsedPack = JSON.parse(packJson) as { format: string; schemaVersion: number; games: unknown[] };
    expect(parsedPack.format).toBe('gpe-game-pack');
    expect(parsedPack.schemaVersion).toBe(2);
    expect(parsedPack.games).toHaveLength(1);

    const storeB = new LibraryStore(dirB);
    const res = storeB.importGamePack(packJson);
    expect(res.added).toBe(1);

    const imported = storeB.getById(created.id);
    expect(imported?.defaultActivityType).toBe(2);
    expect(imported?.defaultStatusDisplayType).toBe(2);
    expect(imported?.tags).toEqual(['RPG', 'Music']);
    expect(imported?.buttons?.[0]?.label).toBe('Site');
  });
});
