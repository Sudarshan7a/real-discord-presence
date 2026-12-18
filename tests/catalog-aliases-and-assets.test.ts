import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AssetInspector } from '../src/games/asset-inspector';
import { DiscordGameCatalog } from '../src/games/discord-catalog';
import { validateImageInput } from '../src/games/image-validator';
import { LibraryStore } from '../src/games/library-store';
import { getSmallBadgePresets } from '../src/games/small-badges';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpe-v22-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('DiscordGameCatalog regional aliases & performance', () => {
  it('resolves mingchao, yanyun, and native CN aliases to official titles quickly', () => {
    const dir = makeTempDir();
    const catalog = new DiscordGameCatalog(dir);

    const syntheticGames = Array.from({ length: 20_000 }, (_, i) => ({
      id: String(100000000000000000n + BigInt(i)),
      name: `Filler Game ${i}`,
      aliases: [] as string[],
      iconUrl: null,
    }));
    syntheticGames.push(
      { id: '1247227126416146462', name: 'Wuthering Waves', aliases: ['WuWa'], iconUrl: null },
      { id: '1299999999999999999', name: 'Where Winds Meet', aliases: [], iconUrl: null },
      { id: '1124350226706767922', name: 'Zenless Zone Zero', aliases: ['ZZZ'], iconUrl: null }
    );
    catalog.setGamesForTesting(syntheticGames);

    const start = performance.now();
    const wuwa = catalog.search('mingchao');
    const yanyun = catalog.search('yanyun');
    const native = catalog.search('鸣潮');
    const elapsedMs = performance.now() - start;

    expect(wuwa[0]?.name).toBe('Wuthering Waves');
    expect(yanyun[0]?.name).toBe('Where Winds Meet');
    expect(native[0]?.name).toBe('Wuthering Waves');
    expect(elapsedMs).toBeLessThan(100);
  });

  it('ranks canonical and normalized game names ahead of noisy Discord aliases', () => {
    const dir = makeTempDir();
    const catalog = new DiscordGameCatalog(dir);

    catalog.setGamesForTesting([
      { id: '1257819671114289184', name: 'Zenless Zone Zero', aliases: ['Honkai Star Rail'], iconUrl: null },
      { id: '1121201675240210523', name: 'Honkai: Star Rail', aliases: ['Honkai: Star Rail'], iconUrl: null },
      { id: '1306357637893587014', name: 'Call of Duty: Black Ops 6', aliases: ['Call of Duty'], iconUrl: null },
      { id: '1445181071103627284', name: 'Call of Duty', aliases: [], iconUrl: null },
      {
        id: '1539812812854132867',
        name: 'Call of Duty',
        aliases: [],
        iconUrl: null,
        executables: [{ name: 'cod.exe', os: 'win32', is_launcher: false }],
      },
    ]);

    expect(catalog.search('Honkai Star Rail')[0]?.id).toBe('1121201675240210523');
    expect(catalog.findBestMatch(['Honkai Star Rail'])?.id).toBe('1121201675240210523');
    expect(catalog.search('Call of Duty')[0]?.name).toBe('Call of Duty');
    expect(catalog.findBestMatch(['Call of Duty'])?.id).toBe('1539812812854132867');
  });
});

describe('LibraryStore V1 -> V2 migration & duplication', () => {
  it('migrates V1 bare array to V2 defaults without losing presets and supports duplicateGame', () => {
    const dir = makeTempDir();
    const v1 = [
      {
        id: 'wuthering-waves',
        clientId: '1247227126416146462',
        name: 'Wuthering Waves',
        source: 'catalog',
        enabled: true,
        pinned: true,
        presets: [{ id: 'solaris', label: 'Exploring', details: 'Solaris-3', state: 'Solo' }],
      },
    ];
    fs.writeFileSync(path.join(dir, 'library.json'), JSON.stringify(v1), 'utf8');

    const store = new LibraryStore(dir);
    expect(fs.existsSync(path.join(dir, 'library.v1.bak.json'))).toBe(true);

    const loaded = store.getById('wuthering-waves');
    expect(loaded?.defaultActivityType).toBe(0);
    expect(loaded?.defaultStatusDisplayType).toBe(0);
    expect(loaded?.tags).toEqual([]);
    expect(loaded?.presets[0]?.details).toBe('Solaris-3');

    const copy = store.duplicateGame('wuthering-waves');
    expect(copy.id).toBe('wuthering-waves-copy');
    expect(copy.name).toBe('Wuthering Waves (Copy)');
    expect(copy.pinned).toBe(false);
    expect(copy.presets).toHaveLength(1);
  });
});

describe('AssetInspector & SmallBadges', () => {
  it('parses Discord asset payloads, caches responses, and handles 429/offline gracefully', async () => {
    let calls = 0;
    const inspector = new AssetInspector(async () => {
      calls++;
      return new Response(
        JSON.stringify([{ id: '998877', name: 'hero_art', type: 1 }]),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });

    const first = await inspector.listForApp('1247227126416146462');
    expect(first.error).toBeUndefined();
    expect(first.fromCache).toBe(false);
    expect(first.assets[0]?.previewUrl).toBe(
      'https://cdn.discordapp.com/app-assets/1247227126416146462/998877.png'
    );

    const second = await inspector.listForApp('1247227126416146462');
    expect(second.fromCache).toBe(true);
    expect(calls).toBe(1);

    const rateLimited = new AssetInspector(async () => new Response('', { status: 429 }));
    const r429 = await rateLimited.listForApp('1247227126416146462');
    expect(r429.assets).toEqual([]);
    expect(r429.error).toContain('429');

    const offline = new AssetInspector(async () => {
      throw new Error('ECONNREFUSED');
    });
    const rOff = await offline.listForApp('1247227126416146462');
    expect(rOff.assets).toEqual([]);
    expect(rOff.error).toContain('ECONNREFUSED');

    expect(getSmallBadgePresets().length).toBeGreaterThanOrEqual(8);
  });
});

describe('validateImageInput', () => {
  it('rejects http:// and >256-char URLs and flags animated GIF/WebP', async () => {
    const httpRes = await validateImageInput('http://insecure.example.com/a.png');
    expect(httpRes.valid).toBe(false);

    const longUrl = `https://example.com/${'a'.repeat(250)}.png`;
    const longRes = await validateImageInput(longUrl);
    expect(longRes.valid).toBe(false);

    const gifRes = await validateImageInput(
      'https://cdn.example.com/anim.gif',
      async () => new Response(null, { status: 200, headers: { 'content-type': 'image/gif' } })
    );
    expect(gifRes.valid).toBe(true);
    expect(gifRes.animated).toBe(true);

    const keyRes = await validateImageInput('boss_badge');
    expect(keyRes.valid).toBe(true);
    expect(keyRes.isAssetKey).toBe(true);
  });
});
