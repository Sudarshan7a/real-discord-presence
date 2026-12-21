import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SYNTHETIC_PID_MIN,
  buildCanonicalRunningGame,
  deriveSyntheticPid,
} from '../canonical-running-game';
import {
  createRegisteredGamesController,
  type DiscordSeenGameLike,
} from '../console-bridge-registry';
import type {
  CanonicalRunningGame,
  RegisteredGamesSyncResult,
} from '../priority-registry-types';

afterEach(() => {
  vi.useRealTimers();
});

function makeDetectableGame(): CanonicalRunningGame {
  return buildCanonicalRunningGame({
    entry: {
      appId: '356875221078245376',
      canonicalName: 'VALORANT',
      relPath: 'shooter/binaries/win64/valorant-win64-shipping.exe',
      exeName: 'valorant-win64-shipping.exe',
      arguments: [],
      verified: true,
    },
    startMs: 1_766_200_000_000,
  });
}

function makeUnlistedGame(): CanonicalRunningGame {
  return buildCanonicalRunningGame({
    entry: {
      appId: '1400000000000000001',
      canonicalName: 'Marathon',
      relPath: 'marathon/marathon.exe',
      exeName: 'marathon.exe',
      arguments: [],
      verified: false,
    },
    startMs: 1_766_200_010_000,
  });
}

describe('canonical-running-game', () => {
  it('derives deterministic high-range synthetic PIDs and strict canonical fields', () => {
    const pidA = deriveSyntheticPid('356875221078245376');
    const pidB = deriveSyntheticPid('356875221078245376');
    expect(pidA).toBe(pidB);
    expect(pidA).toBeGreaterThanOrEqual(SYNTHETIC_PID_MIN);

    const game = makeDetectableGame();
    expect(game.exePath).toBe(
      'c:/games/356875221078245376/shooter/binaries/win64/valorant-win64-shipping.exe',
    );
    expect(game.cmdLine).toBe(
      '"c:\\games\\356875221078245376\\shooter\\binaries\\win64\\valorant-win64-shipping.exe"',
    );
    expect(game.hidden).toBe(false);
    expect(game.isLauncher).toBe(false);
  });
});

describe('console-bridge-registry', () => {
  it('persists detectable games via RUNNING_GAMES_CHANGE and skips RUNNING_GAME_ADD_OVERRIDE', async () => {
    vi.useFakeTimers();
    const dispatched: Array<Record<string, unknown>> = [];
    const seenGames: DiscordSeenGameLike[] = [];
    const setActiveGame = vi.fn();

    const controller = createRegisteredGamesController({
      verifyDelayMs: 150,
      priorityController: { setActiveGame },
      runningGameStore: {
        getRunningGames: () => [{ id: '999999999999999999', pid: 2222, name: 'Other' }],
        getGamesSeen: () => seenGames,
      },
      dispatcher: {
        dispatch(action) {
          dispatched.push(action);
          // Simulate Discord's native reducer recording a verified detectable game
          if (action.type === 'RUNNING_GAMES_CHANGE' && Array.isArray(action.added)) {
            for (const g of action.added as CanonicalRunningGame[]) {
              if (g.verified) {
                seenGames.push({ id: g.id, exePath: g.exePath, name: g.name });
              }
            }
          }
        },
      },
    });

    const game = makeDetectableGame();
    const promise = controller.startSession(game);
    await vi.advanceTimersByTimeAsync(150);
    const result = await promise;

    expect(result.status).toBe('persisted_verified');
    expect(dispatched.map((a) => a.type)).toEqual(['RUNNING_GAMES_CHANGE']);
    expect(setActiveGame).toHaveBeenCalledWith(game);

    // Stopping removes active game via RUNNING_GAMES_CHANGE without deleting history
    controller.stopSession();
    expect(dispatched.map((a) => a.type)).toEqual([
      'RUNNING_GAMES_CHANGE',
      'RUNNING_GAMES_CHANGE',
    ]);
    expect(dispatched[1]?.removed).toEqual([game]);
    expect(
      dispatched.some((a) => a.type === 'RUNNING_GAME_DELETE_ENTRY'),
    ).toBe(false);
    expect(setActiveGame).toHaveBeenLastCalledWith(null);
  });

  it('falls back to RUNNING_GAME_ADD_OVERRIDE for executables: [] games when missed in gamesSeen', async () => {
    vi.useFakeTimers();
    const dispatched: Array<Record<string, unknown>> = [];
    const seenGames: DiscordSeenGameLike[] = [];
    const emitted: RegisteredGamesSyncResult[] = [];

    const game = makeUnlistedGame();

    const controller = createRegisteredGamesController({
      verifyDelayMs: 150,
      priorityController: { setActiveGame: vi.fn() },
      onSyncResult: (r) => emitted.push(r),
      runningGameStore: {
        getRunningGames: () => [],
        getGamesSeen: () => seenGames,
      },
      dispatcher: {
        dispatch(action) {
          dispatched.push(action);
          if (action.type === 'RUNNING_GAME_ADD_OVERRIDE' && action.pid === game.pid) {
            seenGames.push({ id: game.id, exePath: game.exePath, name: game.name });
          }
        },
      },
    });

    const promise = controller.startSession(game);
    await vi.advanceTimersByTimeAsync(150);
    const result = await promise;

    expect(result.status).toBe('persisted_override');
    expect(dispatched.map((a) => a.type)).toEqual([
      'RUNNING_GAMES_CHANGE',
      'RUNNING_GAME_ADD_OVERRIDE',
    ]);
    expect(dispatched[1]?.pid).toBe(game.pid);
    expect(emitted).toHaveLength(1);
  });

  it('respects verified_only and off sync modes without dispatching overrides', async () => {
    vi.useFakeTimers();
    const dispatched: Array<Record<string, unknown>> = [];
    const game = makeUnlistedGame();

    const controller = createRegisteredGamesController({
      verifyDelayMs: 150,
      priorityController: { setActiveGame: vi.fn() },
      runningGameStore: {
        getRunningGames: () => [],
        getGamesSeen: () => [],
      },
      dispatcher: {
        dispatch: (a) => dispatched.push(a),
      },
    });

    // 1. verified_only skips RUNNING_GAME_ADD_OVERRIDE
    controller.setSyncMode('verified_only');
    const verifiedOnlyPromise = controller.startSession(game);
    await vi.advanceTimersByTimeAsync(150);
    expect((await verifiedOnlyPromise).status).toBe('skipped_verified_only');
    expect(dispatched.map((a) => a.type)).toEqual(['RUNNING_GAMES_CHANGE']);

    // 2. off skips FluxDispatcher persistence entirely
    dispatched.length = 0;
    controller.setSyncMode('off');
    const offResult = await controller.startSession(game);
    expect(offResult.status).toBe('skipped_off');
    expect(dispatched).toEqual([]);
  });

  it('cancels prior verification timer cleanly on rapid game switch', async () => {
    vi.useFakeTimers();
    const dispatched: Array<Record<string, unknown>> = [];
    const seenGames: DiscordSeenGameLike[] = [];

    const controller = createRegisteredGamesController({
      verifyDelayMs: 200,
      priorityController: { setActiveGame: vi.fn() },
      runningGameStore: {
        getRunningGames: () => [],
        getGamesSeen: () => seenGames,
      },
      dispatcher: {
        dispatch(action) {
          dispatched.push(action);
          if (action.type === 'RUNNING_GAME_ADD_OVERRIDE') {
            seenGames.push({ id: '1400000000000000001' });
          }
        },
      },
    });

    const firstGame = makeDetectableGame();
    const secondGame = makeUnlistedGame();

    const firstPromise = controller.startSession(firstGame);
    await vi.advanceTimersByTimeAsync(50);

    // Switch before first verification timer fires
    const secondPromise = controller.startSession(secondGame);
    const firstResult = await firstPromise;
    expect(firstResult.status).toBe('pending_poll');

    await vi.advanceTimersByTimeAsync(200);
    const secondResult = await secondPromise;
    expect(secondResult.status).toBe('persisted_override');

    // Only the second game should have triggered RUNNING_GAME_ADD_OVERRIDE
    const overrides = dispatched.filter((a) => a.type === 'RUNNING_GAME_ADD_OVERRIDE');
    expect(overrides).toHaveLength(1);
    expect(overrides[0]?.pid).toBe(secondGame.pid);
  });
});
