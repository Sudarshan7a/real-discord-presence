import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  extractSteamAppId,
  resolveCatalogIconWithFallback,
  steamHeaderUrl,
  stripEditionSuffix,
} from '../src/games/icon-fallback';
import type { CatalogGame } from '../src/shared/types';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('icon fallback pipeline', () => {
  it('strips common edition, remaster, and demo suffixes', () => {
    expect(
      stripEditionSuffix("Jorel's Brother and the Most Important Game of the Galaxy: Complete Edition")
    ).toBe("Jorel's Brother and the Most Important Game of the Galaxy");
    expect(stripEditionSuffix('Game Title - Deluxe Edition')).toBe('Game Title');
    expect(stripEditionSuffix('Some Indie Demo')).toBe('Some Indie');
    expect(stripEditionSuffix('Zenless Zone Zero')).toBeNull();
  });

  it('extracts valid numeric Steam SKU ids', () => {
    const game: CatalogGame = {
      id: '1442716435523829875',
      name: 'Example',
      aliases: [],
      iconUrl: null,
      third_party_skus: [{ distributor: 'steam', id: '1398910' }],
    };
    expect(extractSteamAppId(game)).toBe('1398910');
    expect(steamHeaderUrl('1398910')).toBe('https://cdn.akamai.steamstatic.com/steam/apps/1398910/header.jpg');
  });

  it('inherits base-game sibling Discord /rpc icon when edition entry has icon: null', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('1442716435523829875/rpc')) {
        return new Response(JSON.stringify({ icon: null }), { status: 200 });
      }
      if (url.includes('1442711753392656424/rpc')) {
        return new Response(JSON.stringify({ icon: '0ef9b715d6ef9e748ce09df344130c8f' }), { status: 200 });
      }
      return new Response('', { status: 404 });
    });

    const edition: CatalogGame = {
      id: '1442716435523829875',
      name: "Jorel's Brother and the Most Important Game of the Galaxy: Complete Edition",
      aliases: [],
      iconUrl: null,
    };
    const base: CatalogGame = {
      id: '1442711753392656424',
      name: "Jorel's Brother and the Most Important Game of the Galaxy",
      aliases: [],
      iconUrl: null,
    };

    const resolved = await resolveCatalogIconWithFallback(edition.id, edition, () => base);
    expect(resolved).toBe(
      'https://cdn.discordapp.com/app-icons/1442711753392656424/0ef9b715d6ef9e748ce09df344130c8f.png?size=256'
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
