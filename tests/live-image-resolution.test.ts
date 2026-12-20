import { describe, expect, it } from 'vitest';
import { buildPresencePayload } from '../src/core/activity-builder';
import { ConsoleBridgeDriver } from '../src/core/console-bridge-driver';
import { ConsoleBridgeServer } from '../src/core/console-bridge-server';
import { AppSettingsSchema } from '../src/games/schema';
import type { SavedGame, SessionSnapshot } from '../src/shared/types';
import WebSocket from 'ws';

function makeSnapshot(overrides: Partial<SessionSnapshot> = {}): SessionSnapshot {
  return {
    status: 'active',
    pauseReason: 'none',
    pipeIndex: 0,
    activeGameId: 'elden-ring',
    activeGameName: 'ELDEN RING',
    activePresetId: null,
    activityType: 0,
    statusDisplayType: 2,
    details: 'Nightreign · Nightlord Expedition',
    state: 'Boss Progression',
    largeImage: 'elden_ring_cover',
    timerMode: 'elapsed',
    offsetMinutes: 0,
    countdownMinutes: 25,
    startTimestamp: 1700000000,
    endTimestamp: null,
    rateLimitUntil: null,
    autoRotate: false,
    autoRotateMinutes: 3,
    ...overrides,
  };
}

describe('live Discord Rich Presence image resolution', () => {
  it('omits unverified *_cover keys and Discord CDN app-icons URLs so Discord shows the official game icon', () => {
    const eldenRing: SavedGame = {
      id: 'elden-ring',
      name: 'ELDEN RING',
      clientId: '1402418436809953330',
      iconUrl: 'https://cdn.discordapp.com/app-icons/1402418436809953330/28c674e1de18e7a100a44559d64a55b8.png?size=256',
      source: 'catalog',
      enabled: true,
      pinned: false,
      defaultActivityType: 0,
      defaultStatusDisplayType: 2,
      presets: [],
      buttons: [],
      tags: [],
      createdAt: 1,
      updatedAt: 1,
    };

    const fromFakeKey = buildPresencePayload(eldenRing, makeSnapshot(), AppSettingsSchema.parse({}));
    expect(fromFakeKey.assets?.large_image).toBeUndefined();
    expect(fromFakeKey.assets).toBeUndefined();

    const fromCdnIcon = buildPresencePayload(
      eldenRing,
      makeSnapshot({ largeImage: eldenRing.iconUrl }),
      AppSettingsSchema.parse({})
    );
    expect(fromCdnIcon.assets?.large_image).toBeUndefined();
    expect(fromCdnIcon.assets).toBeUndefined();
  });

  it('keeps external HTTPS artwork and verified portal asset keys on the wire', () => {
    const eldenRing: SavedGame = {
      id: 'elden-ring',
      name: 'ELDEN RING',
      clientId: '1402418436809953330',
      iconUrl: null,
      source: 'catalog',
      enabled: true,
      pinned: false,
      defaultActivityType: 0,
      defaultStatusDisplayType: 2,
      presets: [],
      buttons: [],
      tags: [],
      createdAt: 1,
      updatedAt: 1,
    };

    const external = buildPresencePayload(
      eldenRing,
      makeSnapshot({ largeImage: 'https://cdn.example.com/elden-hero.webp' }),
      AppSettingsSchema.parse({})
    );
    expect(external.assets?.large_image).toBe('https://cdn.example.com/elden-hero.webp');

    const leagueLegacy: SavedGame = { ...eldenRing, id: 'league-legacy', clientId: '356869127241072640' };
    const portalKey = buildPresencePayload(
      leagueLegacy,
      makeSnapshot({ largeImage: 'sr_logo' }),
      AppSettingsSchema.parse({})
    );
    expect(portalKey.assets?.large_image).toBe('sr_logo');
  });

  it('drops fake *_cover keys and cdn app-icons URLs in Console Bridge (Engine B), extracts app-assets snowflakes, and forwards external HTTPS URLs for fetchAssetIds resolution', async () => {
    const srv = new ConsoleBridgeServer({ ports: [0] });
    const { port, token } = await srv.start();
    const ws = new WebSocket(`ws://127.0.0.1:${port}/?token=${token}`, {
      headers: { Origin: 'https://discord.com', Host: `127.0.0.1:${port}` },
    });
    const received: Array<Record<string, unknown>> = [];
    ws.on('message', (d) => received.push(JSON.parse(String(d)) as Record<string, unknown>));
    await new Promise<void>((r) => ws.once('open', () => r()));

    try {
      const driver = new ConsoleBridgeDriver(srv, { virtualPid: 99999 });
      await driver.start(
        {
          packId: 'elden-ring',
          applicationId: '1402418436809953330',
          name: 'ELDEN RING',
          exeName: 'eldenring.exe',
          relativePath: 'eldenring.exe',
          arguments: [],
          steamAppId: '1245620',
          steamInstallDir: null,
          antiCheatGuard: 'none',
        },
        {
          applicationId: '1402418436809953330',
          type: 0,
          statusDisplayType: 2,
          details: 'Nightreign',
          state: 'Boss Progression',
          largeImage: 'elden_ring_cover',
          smallImage: 'https://cdn.discordapp.com/app-assets/356869127241072640/920454962151043132.png',
        }
      );
      await new Promise((r) => setTimeout(r, 80));
      const msg = received.at(-1) as { activity?: { assets?: { large_image?: string; small_image?: string } } };
      expect(msg.activity?.assets?.large_image).toBeUndefined();
      expect(msg.activity?.assets?.small_image).toBe('920454962151043132');

      await driver.updateRpc({
        applicationId: '1402418436809953330',
        type: 0,
        statusDisplayType: 2,
        details: 'Nightreign',
        state: 'Boss Progression',
        largeImage: 'https://cdn.example.com/elden-hero.webp',
        smallImage: 'https://cdn.discordapp.com/app-icons/1402418436809953330/icon.png',
      });
      await new Promise((r) => setTimeout(r, 80));
      const next = received.at(-1) as { activity?: { assets?: { large_image?: string; small_image?: string } } };
      expect(next.activity?.assets?.large_image).toBe('https://cdn.example.com/elden-hero.webp');
      expect(next.activity?.assets?.small_image).toBeUndefined();
    } finally {
      ws.terminate();
      await srv.stop();
    }
  });
});
