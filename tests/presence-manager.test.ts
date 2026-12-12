import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConflictWatcher, parseTasklistCsv } from '../src/core/conflict-watcher';
import { PresenceManager } from '../src/core/presence-manager';
import { isWithinQuietHours } from '../src/core/privacy-guard';
import { interpolateTemplate } from '../src/core/template-engine';
import type { HardenedDiscordIpc } from '../src/discord/ipc-client';
import { LibraryStore } from '../src/games/library-store';
import { DiscordIpcError } from '../src/shared/errors';
import type { SanitizedActivityPayload } from '../src/shared/types';
import { MockDiscordIpcServer } from './mock-discord-ipc';

const tempDirs: string[] = [];
const activeServers: MockDiscordIpcServer[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpe-pm-'));
  tempDirs.push(dir);
  return dir;
}

function makeTestPipePath(id: string, index: number): string {
  if (process.platform === 'win32') {
    return `\\\\.\\pipe\\gpe-pm-${process.pid}-${id}-${index}`;
  }
  return path.join(os.tmpdir(), `gpe-pm-${process.pid}-${id}-${index}.sock`);
}

class FakeIpcClient extends EventEmitter {
  public connected = false;
  public pushedPayloads: Array<SanitizedActivityPayload | null> = [];
  public connectCalls = 0;
  public nextConnectError: Error | null = null;

  public async connect(_clientId: string): Promise<{ username?: string; pipeIndex: number }> {
    this.connectCalls++;
    if (this.nextConnectError) {
      throw this.nextConnectError;
    }
    this.connected = true;
    return { username: 'FakeUser', pipeIndex: 0 };
  }

  public async setActivity(activity: SanitizedActivityPayload | null): Promise<number> {
    this.pushedPayloads.push(activity);
    return 4;
  }

  public async disconnect(): Promise<void> {
    this.connected = false;
  }

  public getTrace() {
    return [];
  }
}

afterEach(async () => {
  vi.useRealTimers();
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
  await Promise.all(activeServers.splice(0).map((s) => s.stop()));
});

describe('PresenceManager (live socket concurrency)', () => {
  it('handles overlapping turnOff followed immediately by turnOn without clobbering the new session', async () => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const server = new MockDiscordIpcServer({
      pipePath: makeTestPipePath(id, 0),
      clearDelayMs: 30,
    });
    await server.start();
    activeServers.push(server);

    const store = new LibraryStore(makeTempDir());
    const game = store.addCustomGame({
      name: 'Petit Planet',
      clientId: '1555078804370890823',
      details: 'Exploring',
      state: 'Online',
    });

    const manager = new PresenceManager(store, {
      ipcOptions: { pipePathResolver: (i) => makeTestPipePath(id, i) },
    });

    try {
      await manager.turnOn({ gameId: game.id });
      expect(manager.getSnapshot().status).toBe('active');

      const offPromise = manager.turnOff();
      const onPromise = manager.turnOn({ gameId: game.id });
      await Promise.all([offPromise, onPromise]);

      const snap = manager.getSnapshot();
      expect(snap.status).toBe('active');
      expect(snap.activeGameId).toBe(game.id);
      expect(manager.getLogs().some((l) => l.level === 'error')).toBe(false);
    } finally {
      await manager.turnOff();
    }
  });

  it('switches directly between two games with different App IDs without SOCKET_CLOSED', async () => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const petitId = '1555078804370890823';
    const wuwaId = '1247227126416146462';

    const server = new MockDiscordIpcServer({
      pipePath: makeTestPipePath(id, 0),
      handshakeDelayMsByClientId: { [wuwaId]: 30 },
    });
    await server.start();
    activeServers.push(server);

    const store = new LibraryStore(makeTempDir());
    const petit = store.addCustomGame({
      name: 'Petit Planet',
      clientId: petitId,
      details: 'Exploring',
      state: 'Online',
    });
    const wuwa = store.addCustomGame({
      name: 'Wuthering Waves',
      clientId: wuwaId,
      details: 'Solaris-3',
      state: 'Exploring',
    });

    const manager = new PresenceManager(store, {
      ipcOptions: { pipePathResolver: (i) => makeTestPipePath(id, i) },
    });

    try {
      await manager.turnOn({ gameId: petit.id });
      const switched = await manager.turnOn({ gameId: wuwa.id });

      expect(switched.status).toBe('active');
      expect(switched.activeGameId).toBe(wuwa.id);
      expect(manager.getLogs().some((l) => l.level === 'error')).toBe(false);
    } finally {
      await manager.turnOff();
    }
  });
});

describe('PresenceManager V2 Automation & State Machine (fake timers)', () => {
  it('coalesces 10 rapid updateActivity calls within 3s into 1 trailing push after 15.5s and preserves/resets startTimestamp', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));

    const fakeIpc = new FakeIpcClient();
    const store = new LibraryStore(makeTempDir());
    const gameA = store.addCustomGame({
      name: 'Game A',
      clientId: '1555078804370890823',
      details: 'Lobby',
      state: 'Idle',
    });
    const gameB = store.addCustomGame({
      name: 'Game B',
      clientId: '1247227126416146462',
      details: 'Menu',
      state: 'Ready',
    });

    const manager = new PresenceManager(store, {
      ipc: fakeIpc as unknown as HardenedDiscordIpc,
    });

    await manager.turnOn({ gameId: gameA.id });
    const initialStart = manager.getSnapshot().startTimestamp;
    expect(fakeIpc.pushedPayloads).toHaveLength(1);

    for (let i = 1; i <= 10; i++) {
      await vi.advanceTimersByTimeAsync(250);
      await manager.updateActivity({ details: `Update ${i}`, state: 'Queued' });
    }

    // Still coalescing before 15.5s
    expect(fakeIpc.pushedPayloads).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(13_500);
    expect(fakeIpc.pushedPayloads).toHaveLength(2);
    expect(fakeIpc.pushedPayloads[1]?.details).toBe('Update 10');
    expect(manager.getSnapshot().startTimestamp).toBe(initialStart);

    // Switching games resets startTimestamp
    await vi.advanceTimersByTimeAsync(5000);
    await manager.turnOn({ gameId: gameB.id });
    expect(manager.getSnapshot().startTimestamp).toBeGreaterThan(initialStart!);

    await manager.turnOff();
  });

  it('runs weighted scenario sequences using per-preset durationMinutes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T14:00:00Z'));

    const fakeIpc = new FakeIpcClient();
    const store = new LibraryStore(makeTempDir());
    const game = store.addCustomGame({
      name: 'Weighted Game',
      clientId: '1555078804370890823',
      details: 'Step 1',
      state: 'Queue',
    });
    store.updateGame(game.id, {
      presets: [
        { id: 'p1', label: 'Queue', details: 'In Queue', state: 'Waiting', durationMinutes: 2 },
        { id: 'p2', label: 'Match', details: 'In Match', state: 'Round 1', durationMinutes: 5 },
      ],
    });

    const manager = new PresenceManager(store, {
      ipc: fakeIpc as unknown as HardenedDiscordIpc,
    });

    await manager.turnOn({ gameId: game.id, presetId: 'p1', autoRotate: true });
    expect(manager.getSnapshot().activePresetId).toBe('p1');

    // Before 2 minutes -> still p1
    await vi.advanceTimersByTimeAsync(110_000);
    expect(manager.getSnapshot().activePresetId).toBe('p1');

    // At 2 minutes -> advances to p2
    await vi.advanceTimersByTimeAsync(15_000);
    expect(manager.getSnapshot().activePresetId).toBe('p2');

    // Before 5 more minutes -> still p2
    await vi.advanceTimersByTimeAsync(240_000);
    expect(manager.getSnapshot().activePresetId).toBe('p2');

    // After 5 minutes -> wraps back to p1
    await vi.advanceTimersByTimeAsync(70_000);
    expect(manager.getSnapshot().activePresetId).toBe('p1');

    await manager.turnOff();
  });

  it('pauses during overnight Quiet Hours and resumes afterward with a fresh timestamp', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 1, 22, 50, 0));

    const fakeIpc = new FakeIpcClient();
    const store = new LibraryStore(makeTempDir());
    store.updateSettings({
      quietHours: { enabled: true, startHHMM: '23:00', endHHMM: '07:00' },
    });
    const game = store.addCustomGame({
      name: 'Night Game',
      clientId: '1555078804370890823',
      details: 'Playing',
      state: 'Online',
    });

    const manager = new PresenceManager(store, {
      ipc: fakeIpc as unknown as HardenedDiscordIpc,
    });

    await manager.turnOn({ gameId: game.id });
    const startBefore = manager.getSnapshot().startTimestamp;
    expect(manager.getSnapshot().status).toBe('active');

    await manager.evaluateAutomation(new Date(2026, 5, 1, 23, 5, 0), 0);
    expect(manager.getSnapshot().status).toBe('paused');
    expect(manager.getSnapshot().pauseReason).toBe('quiet_hours');
    expect(fakeIpc.pushedPayloads[fakeIpc.pushedPayloads.length - 1]).toBeNull();

    vi.setSystemTime(new Date(2026, 5, 2, 7, 1, 0));
    await manager.evaluateAutomation(new Date(2026, 5, 2, 7, 1, 0), 0);
    expect(manager.getSnapshot().status).toBe('active');
    expect(manager.getSnapshot().pauseReason).toBe('none');
    expect(manager.getSnapshot().startTimestamp).toBeGreaterThan(startBefore!);

    await manager.turnOff();
  });

  it('triggers Idle AFK after threshold and restores on user activity return', async () => {
    const fakeIpc = new FakeIpcClient();
    const store = new LibraryStore(makeTempDir());
    store.updateSettings({
      idleAfk: {
        enabled: true,
        thresholdMinutes: 10,
        behavior: 'afk_status',
        afkDetails: 'Stepped Away',
        afkState: 'AFK in {game}',
      },
    });
    const game = store.addCustomGame({
      name: 'AFK Game',
      clientId: '1555078804370890823',
      details: 'Exploring',
      state: 'Active',
    });

    const manager = new PresenceManager(store, {
      ipc: fakeIpc as unknown as HardenedDiscordIpc,
    });
    await manager.turnOn({ gameId: game.id });

    await manager.evaluateAutomation(new Date(), 600);
    expect(manager.getSnapshot().status).toBe('paused');
    expect(manager.getSnapshot().pauseReason).toBe('system_idle');
    const afkPayload = fakeIpc.pushedPayloads[fakeIpc.pushedPayloads.length - 1];
    expect(afkPayload?.details).toBe('Stepped Away');
    expect(afkPayload?.state).toBe('AFK in AFK Game');

    await manager.evaluateAutomation(new Date(), 5);
    expect(manager.getSnapshot().status).toBe('active');
    expect(manager.getSnapshot().pauseReason).toBe('none');

    await manager.turnOff();
  });

  it('uses exponential backoff (3s -> 6s -> 12s -> 20s) and halts immediately on ADMIN_PERMISSION_MISMATCH', async () => {
    vi.useFakeTimers();
    const fakeIpc = new FakeIpcClient();
    const store = new LibraryStore(makeTempDir());
    const game = store.addCustomGame({
      name: 'Retry Game',
      clientId: '1555078804370890823',
      details: 'Playing',
      state: 'Online',
    });

    const manager = new PresenceManager(store, {
      ipc: fakeIpc as unknown as HardenedDiscordIpc,
    });

    fakeIpc.nextConnectError = new DiscordIpcError('DISCORD_NOT_RUNNING', 'Not open');
    await manager.turnOn({ gameId: game.id });
    expect(manager.getSnapshot().status).toBe('reconnecting');
    expect(fakeIpc.connectCalls).toBe(1);

    await vi.advanceTimersByTimeAsync(3000); // 3s
    expect(fakeIpc.connectCalls).toBe(2);

    await vi.advanceTimersByTimeAsync(6000); // 6s
    expect(fakeIpc.connectCalls).toBe(3);

    await vi.advanceTimersByTimeAsync(12_000); // 12s
    expect(fakeIpc.connectCalls).toBe(4);

    // Next delay is capped at 20s and encounters ADMIN_PERMISSION_MISMATCH -> halts
    fakeIpc.nextConnectError = new DiscordIpcError('ADMIN_PERMISSION_MISMATCH', 'Run as admin');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(fakeIpc.connectCalls).toBe(5);
    expect(manager.getSnapshot().status).toBe('error');
    expect(manager.getSnapshot().errorCode).toBe('ADMIN_PERMISSION_MISMATCH');

    await vi.advanceTimersByTimeAsync(60_000);
    expect(fakeIpc.connectCalls).toBe(5);

    await manager.turnOff();
  });
});

describe('TemplateEngine, PrivacyGuard & ConflictWatcher', () => {
  it('interpolates safe tokens, leaves unknown tokens intact, and detects conflicts from CSV', async () => {
    const fixedDate = new Date(2026, 5, 1, 9, 5, 0);
    const out = interpolateTemplate('{region} | {rank} | {time} | {unknown}', {
      now: fixedDate,
      game: 'Wuthering Waves',
      region: 'SEA',
      rank: 'UL 80',
    });
    expect(out).toBe('SEA | UL 80 | 09:05 | {unknown}');
    expect(isWithinQuietHours(new Date(2026, 5, 1, 1, 30), '23:00', '07:00')).toBe(true);
    expect(isWithinQuietHours(new Date(2026, 5, 1, 12, 0), '23:00', '07:00')).toBe(false);

    const parsed = parseTasklistCsv('"explorer.exe","1234","Console","1","50,000 K"\r\n"VALORANT-Win64-Shipping.exe","5555","Console","1","100 K"');
    expect(parsed).toContain('valorant-win64-shipping.exe');

    const watcher = new ConflictWatcher(async () => parsed);
    const match = await watcher.findRunningConflict({
      enabled: true,
      watchedProcesses: ['VALORANT-Win64-Shipping.exe'],
    });
    expect(match).toBe('VALORANT-Win64-Shipping.exe');
  });
});
