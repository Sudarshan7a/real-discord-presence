import type { PriorityHookController } from './console-bridge-priority';
import type { RunningGameLike } from './priority-sorter';
import type {
  CanonicalRunningGame,
  RegisteredGamesSyncMode,
  RegisteredGamesSyncResult,
} from './priority-registry-types';

export interface DiscordFluxDispatcherLike {
  dispatch: (action: Record<string, unknown>) => void;
}

export interface DiscordSeenGameLike {
  id?: string | null;
  exePath?: string | null;
  name?: string | null;
}

export interface DiscordRegistryRunningGameStoreLike {
  getRunningGames?: () => RunningGameLike[];
  getGamesSeen?: (includeHidden?: boolean) => DiscordSeenGameLike[];
}

export interface RegisteredGamesControllerOptions {
  dispatcher: DiscordFluxDispatcherLike;
  runningGameStore: DiscordRegistryRunningGameStoreLike;
  priorityController: Pick<PriorityHookController, 'setActiveGame'>;
  /** Delay (ms) before checking RunningGameStore.getGamesSeen(true) after dispatch. */
  verifyDelayMs?: number;
  nowMs?: () => number;
  onSyncResult?: (result: RegisteredGamesSyncResult) => void;
}

export interface RegisteredGamesController {
  setSyncMode(mode: RegisteredGamesSyncMode): void;
  getSyncMode(): RegisteredGamesSyncMode;
  getActiveGame(): CanonicalRunningGame | null;
  startSession(game: CanonicalRunningGame): Promise<RegisteredGamesSyncResult>;
  stopSession(): void;
  dispose(): void;
}

function isGameInSeenList(
  seen: readonly DiscordSeenGameLike[],
  target: CanonicalRunningGame,
): boolean {
  const targetExe = target.exePath.toLowerCase();
  return seen.some((item) => {
    if (!item) return false;
    if (item.id && String(item.id) === String(target.id)) return true;
    if (item.exePath && item.exePath.toLowerCase() === targetExe) return true;
    return false;
  });
}

function filterOutSyntheticGames(
  games: readonly RunningGameLike[],
  excludePids: ReadonlySet<number>,
  excludeIds: ReadonlySet<string>,
): RunningGameLike[] {
  return games.filter((g) => {
    if (!g) return false;
    if (typeof g.pid === 'number' && excludePids.has(g.pid)) return false;
    if (g.id && excludeIds.has(String(g.id))) return false;
    return true;
  });
}

/**
 * Coordinates Engine B game registration into Discord's Settings -> Registered Games
 * via FluxDispatcher. Never touches QuestsStore and never dispatches
 * RUNNING_GAME_DELETE_ENTRY on stop so play history remains intact.
 */
export function createRegisteredGamesController(
  options: RegisteredGamesControllerOptions,
): RegisteredGamesController {
  const verifyDelayMs = options.verifyDelayMs ?? 150;
  const nowMs = options.nowMs ?? (() => Date.now());

  let syncMode: RegisteredGamesSyncMode = 'verified_and_override';
  let activeGame: CanonicalRunningGame | null = null;
  let sessionSeq = 0;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingResolve: ((res: RegisteredGamesSyncResult) => void) | null = null;

  function emitResult(result: RegisteredGamesSyncResult): RegisteredGamesSyncResult {
    options.onSyncResult?.(result);
    return result;
  }

  function clearPendingVerification(cancelReason?: string): void {
    if (pendingTimer !== null) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    if (pendingResolve && activeGame) {
      const resolve = pendingResolve;
      pendingResolve = null;
      resolve({
        appId: activeGame.id,
        gameName: activeGame.name,
        engine: 'engine-b',
        status: 'pending_poll',
        exePath: activeGame.exePath,
        verified: activeGame.verified,
        timestampMs: nowMs(),
        reason: cancelReason,
      });
    } else {
      pendingResolve = null;
    }
  }

  function readRealRunningGames(
    excludeGames: readonly CanonicalRunningGame[],
  ): RunningGameLike[] {
    const raw = options.runningGameStore.getRunningGames?.() ?? [];
    const pids = new Set(excludeGames.map((g) => g.pid));
    const ids = new Set(excludeGames.map((g) => String(g.id)));
    return filterOutSyntheticGames(raw, pids, ids);
  }

  function checkGamesSeen(game: CanonicalRunningGame): boolean {
    const seen = options.runningGameStore.getGamesSeen?.(true) ?? [];
    return isGameInSeenList(seen, game);
  }

  return {
    setSyncMode(mode) {
      syncMode = mode;
    },

    getSyncMode() {
      return syncMode;
    },

    getActiveGame() {
      return activeGame;
    },

    startSession(game) {
      clearPendingVerification('Superseded by newer session');
      sessionSeq += 1;
      const mySeq = sessionSeq;
      const previousGame = activeGame;
      activeGame = game;

      // Always keep priority hooks aligned with the active game
      options.priorityController.setActiveGame(game);

      if (syncMode === 'off') {
        return Promise.resolve(
          emitResult({
            appId: game.id,
            gameName: game.name,
            engine: 'engine-b',
            status: 'skipped_off',
            exePath: game.exePath,
            verified: game.verified,
            timestampMs: nowMs(),
            reason: 'Registered Games sync disabled by user setting',
          }),
        );
      }

      const exclude = previousGame ? [game, previousGame] : [game];
      const realGames = readRealRunningGames(exclude);

      // Stage 1: Dispatch full RUNNING_GAMES_CHANGE so RunningGameStore's
      // native reducer persists detectable entries with Verified status.
      try {
        options.dispatcher.dispatch({
          type: 'RUNNING_GAMES_CHANGE',
          added: [game],
          removed: previousGame ? [previousGame] : [],
          games: [game, ...realGames],
        });
      } catch (err) {
        return Promise.resolve(
          emitResult({
            appId: game.id,
            gameName: game.name,
            engine: 'engine-b',
            status: 'failed',
            exePath: game.exePath,
            verified: game.verified,
            timestampMs: nowMs(),
            reason: err instanceof Error ? err.message : 'RUNNING_GAMES_CHANGE failed',
          }),
        );
      }

      // Stage 2: Verify gamesSeen after Flux settles; conditionally trigger
      // RUNNING_GAME_ADD_OVERRIDE only if missed and mode allows overrides.
      return new Promise<RegisteredGamesSyncResult>((resolve) => {
        pendingResolve = resolve;
        pendingTimer = setTimeout(() => {
          pendingTimer = null;
          pendingResolve = null;
          if (mySeq !== sessionSeq) return;

          if (checkGamesSeen(game)) {
            resolve(
              emitResult({
                appId: game.id,
                gameName: game.name,
                engine: 'engine-b',
                status: game.verified ? 'persisted_verified' : 'persisted_override',
                exePath: game.exePath,
                verified: game.verified,
                timestampMs: nowMs(),
              }),
            );
            return;
          }

          if (syncMode === 'verified_only') {
            resolve(
              emitResult({
                appId: game.id,
                gameName: game.name,
                engine: 'engine-b',
                status: 'skipped_verified_only',
                exePath: game.exePath,
                verified: game.verified,
                timestampMs: nowMs(),
                reason: 'Game not in gamesSeen and override fallback is disabled',
              }),
            );
            return;
          }

          try {
            options.dispatcher.dispatch({
              type: 'RUNNING_GAME_ADD_OVERRIDE',
              pid: game.pid,
            });
            const persistedAfterOverride = checkGamesSeen(game);
            resolve(
              emitResult({
                appId: game.id,
                gameName: game.name,
                engine: 'engine-b',
                status: persistedAfterOverride ? 'persisted_override' : 'pending_poll',
                exePath: game.exePath,
                verified: false,
                timestampMs: nowMs(),
                reason: persistedAfterOverride
                  ? 'Registered via RUNNING_GAME_ADD_OVERRIDE fallback'
                  : 'Override dispatched; awaiting Discord store flush',
              }),
            );
          } catch (err) {
            resolve(
              emitResult({
                appId: game.id,
                gameName: game.name,
                engine: 'engine-b',
                status: 'failed',
                exePath: game.exePath,
                verified: false,
                timestampMs: nowMs(),
                reason:
                  err instanceof Error
                    ? err.message
                    : 'RUNNING_GAME_ADD_OVERRIDE failed',
              }),
            );
          }
        }, verifyDelayMs);

        if (typeof pendingTimer.unref === 'function') {
          pendingTimer.unref();
        }
      });
    },

    stopSession() {
      clearPendingVerification('Session stopped');
      sessionSeq += 1;
      const previousGame = activeGame;
      activeGame = null;
      options.priorityController.setActiveGame(null);

      if (!previousGame || syncMode === 'off') return;

      const realGames = readRealRunningGames([previousGame]);
      try {
        // Deliberately dispatch RUNNING_GAMES_CHANGE (removed) and NEVER
        // RUNNING_GAME_DELETE_ENTRY so the game stays in Registered Games history.
        options.dispatcher.dispatch({
          type: 'RUNNING_GAMES_CHANGE',
          added: [],
          removed: [previousGame],
          games: realGames,
        });
      } catch {
        // Best-effort cleanup on stop
      }
    },

    dispose() {
      this.stopSession();
    },
  };
}
