import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PresenceManager } from '../src/core/presence-manager';
import { DiscordGameCatalog } from '../src/games/discord-catalog';
import { LibraryStore } from '../src/games/library-store';
import type { SanitizedActivityPayload } from '../src/shared/types';
import { MockDiscordIpcServer } from './mock-discord-ipc';

const tempDirs: string[] = [];
const activeServers: MockDiscordIpcServer[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpe-smoke-'));
  tempDirs.push(dir);
  return dir;
}

function makePipePath(id: string, index: number): string {
  if (process.platform === 'win32') {
    return `\\\\.\\pipe\\gpe-smoke-${process.pid}-${id}-${index}`;
  }
  return path.join(os.tmpdir(), `gpe-smoke-${process.pid}-${id}-${index}.sock`);
}

function walkTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkTsFiles(full));
    else if (entry.name.endsWith('.ts')) results.push(full);
  }
  return results;
}

afterEach(async () => {
  vi.useRealTimers();
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
  await Promise.all(activeServers.splice(0).map((s) => s.stop()));
});

describe('V2 End-to-End Regression Smoke Test', () => {
  it('runs first launch -> alias catalog add -> V2 SET_ACTIVITY -> coalesced update -> disconnect recovery -> turnOff', async () => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const pipe0 = makePipePath(id, 0);
    let server = new MockDiscordIpcServer({ pipePath: pipe0, username: 'SmokeUser' });
    await server.start();
    activeServers.push(server);

    const userData = makeTempDir();
    const store = new LibraryStore(userData);
    expect(store.getGames().length).toBeGreaterThanOrEqual(7);

    const diskLibrary = JSON.parse(
      fs.readFileSync(path.join(userData, 'library.json'), 'utf8')
    ) as { schemaVersion: number; data: unknown[] };
    expect(diskLibrary.schemaVersion).toBe(2);

    const catalog = new DiscordGameCatalog(userData);
    catalog.setGamesForTesting([
      {
        id: '1247227126416146462',
        name: 'Wuthering Waves',
        aliases: ['WuWa'],
        iconUrl: 'https://cdn.discordapp.com/app-icons/1247227126416146462/icon.png',
      },
    ]);

    const hits = catalog.search('mingchao');
    expect(hits[0]?.name).toBe('Wuthering Waves');
    const saved = store.addFromCatalog(hits[0]!);
    const updatedGame = store.updateGame(saved.id, {
      defaultStatusDisplayType: 2,
      smallImage: 'badge_pc',
      smallText: 'PC',
      buttons: [{ label: 'Profile', url: 'https://example.com/u/1' }],
    });

    let currentNow = 1_780_000_000_000;
    const manager = new PresenceManager(store, {
      ipcOptions: { pipePathResolver: (i) => makePipePath(id, i) },
      now: () => currentNow,
    });

    try {
      const snapOn = await manager.turnOn({
        gameId: updatedGame.id,
        statusDisplayType: 2,
        smallImage: 'badge_pc',
        smallText: 'PC',
        buttons: [{ label: 'Profile', url: 'https://example.com/u/1' }],
      });
      expect(snapOn.status).toBe('active');
      expect(snapOn.pipeIndex).toBe(0);

      const firstPayload = server.receivedActivities[0] as SanitizedActivityPayload;
      expect(firstPayload.status_display_type).toBe(2);
      expect(firstPayload.assets?.small_image).toBe('badge_pc');
      expect(firstPayload.buttons?.[0]?.label).toBe('Profile');

      const originalStart = snapOn.startTimestamp;

      // Rapid updates within 2 seconds coalesce into 1 trailing update preserving startTimestamp
      currentNow += 1000;
      await manager.updateActivity({ details: 'Draft 1', state: 'State 1' });
      currentNow += 1000;
      const snapWait = await manager.updateActivity({ details: 'Final Coalesced', state: 'State 2' });
      expect(snapWait.rateLimitUntil).not.toBeNull();
      expect(snapWait.startTimestamp).toBe(originalStart);

      // Simulate server socket drop and restart on same pipe
      await server.stop();
      await new Promise((r) => setTimeout(r, 120));
      expect(['reconnecting', 'active']).toContain(manager.getSnapshot().status);

      server = new MockDiscordIpcServer({ pipePath: pipe0, username: 'SmokeUser' });
      await server.start();
      activeServers.push(server);

      // Wait for automatic reconnect (first backoff step is 3s)
      await new Promise((r) => setTimeout(r, 3400));
      expect(manager.getSnapshot().status).toBe('active');
      expect(server.receivedActivities.length).toBeGreaterThanOrEqual(1);

      const snapOff = await manager.turnOff();
      expect(snapOff.status).toBe('idle');
      expect(server.receivedActivities[server.receivedActivities.length - 1]).toBeNull();
    } finally {
      await manager.turnOff();
    }
  }, 15_000);
});

describe('Anti-Cheat & Discord ToS Static Safety Audit', () => {
  it('contains zero prohibited patterns in src/ and electron/', () => {
    const root = path.resolve(__dirname, '..');
    const files = [
      ...walkTsFiles(path.join(root, 'src')),
      ...walkTsFiles(path.join(root, 'electron')),
    ];

    const forbidden: Array<{ label: string; pattern: RegExp }> = [
      { label: 'WriteProcessMemory', pattern: /WriteProcessMemory/ },
      { label: 'OpenProcess', pattern: /OpenProcess/ },
      { label: 'nodeIntegration: true', pattern: /nodeIntegration\s*:\s*true/ },
      { label: 'contextIsolation: false', pattern: /contextIsolation\s*:\s*false/ },
      { label: 'innerHTML usage', pattern: /\.innerHTML\s*=/ },
      { label: 'AppData discord token/leveldb path', pattern: /APPDATA.*discord.*(?:Local Storage|leveldb)/i },
    ];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      for (const rule of forbidden) {
        expect(content, `${rule.label} found in ${file}`).not.toMatch(rule.pattern);
      }
    }
  });
});
