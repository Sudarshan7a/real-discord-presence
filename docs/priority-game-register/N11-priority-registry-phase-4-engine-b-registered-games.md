# N11 — Phase 4: Engine B Registered Games Persistence Controller

**Track:** Track B (Settings → Registered Games Persistence)  
**Depends On:** Phase 0 (`priority-registry-types.ts`), Phase 1 (`detectable-catalog.ts`), Phase 3 (`console-bridge-priority.ts`)  
**Runtime Impact:** Ensures Engine B sessions write full canonical game records through Discord's `RunningGameStore` reducer so both detectable titles and `executables: []` RPC-only titles typically appear under **Settings → Activity Settings → Registered Games** and persist across Discord restarts.

---

## 1. Why Naive Engine B Scripts Miss Registered Games

1. **Getter-Only Monkey-Patching:** Overriding `RunningGameStore.getRunningGames()` makes a game appear active temporarily, but never invokes `RunningGameStore`'s `RUNNING_GAMES_CHANGE` reducer that writes to persisted `gamesSeen`.
2. **Incomplete `RunningGame` Fields:** Omitting lowercase forward-slash `exePath`, `exeName`, `cmdLine`, `hidden: false`, `isLauncher: false`, or `lastFocused` causes `RunningGameStore` to drop or skip persisting the entry.
3. **Unconditional Overrides:** Calling `RUNNING_GAME_ADD_OVERRIDE` on a detectable game converts a **Verified** game into a manual unverified override. Verifying `getGamesSeen(true)` first and invoking `RUNNING_GAME_ADD_OVERRIDE` only when absent preserves Verified badges for detectable games while still registering `executables: []` titles.
4. **Accidental History Deletion:** Dispatching `RUNNING_GAME_DELETE_ENTRY` on stop wipes the Registered Games entry. Dispatching `RUNNING_GAMES_CHANGE` with `removed: [game]` ends the active session while keeping `"Last played: just now"` intact.

---

## 2. Files to Create / Update

| Action | Path | Purpose |
|---|---|---|
| **Create** | `src/native-engine/canonical-running-game.ts` | Deterministic synthetic PID allocator (`910000`–`999999`) and `CanonicalRunningGame` builder (~95 LOC) |
| **Create** | `src/native-engine/console-bridge-registry.ts` | Two-stage `RUNNING_GAMES_CHANGE` + `getGamesSeen(true)` check + conditional `RUNNING_GAME_ADD_OVERRIDE` controller (~230 LOC) |
| **Update** | Existing Engine B Console Bridge snippet builder (`src/native-engine/console-bridge-snippet.ts` or equivalent) | Wire `createRegisteredGamesController` with `FluxDispatcher`, `RunningGameStore`, and `priorityController`, forwarding `bridge:registered_games_result` over `127.0.0.1` WS |
| **Create** | `src/native-engine/__tests__/console-bridge-registry.test.ts` | Unit tests covering all sync modes, verified vs. override fallback, rapid switches, and history preservation |

---

## 3. Implementation: `src/native-engine/canonical-running-game.ts`

Create `src/native-engine/canonical-running-game.ts`:

```ts
import { sanitizeRelativeExePath, slugifyGameName } from './detectable-catalog';
import {
  CanonicalRunningGameSchema,
  type CanonicalRunningGame,
  type ResolvedDetectableEntry,
} from './priority-registry-types';

export const SYNTHETIC_PID_MIN = 910_000;
export const SYNTHETIC_PID_RANGE = 89_999; // 910,000 .. 999,998 (avoids real low Windows PIDs)

/**
 * Derives a deterministic, non-colliding synthetic PID in [910000, 999998]
 * from a Discord Application ID using FNV-1a 32-bit hashing.
 */
export function deriveSyntheticPid(appId: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < appId.length; i += 1) {
    hash ^= appId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const unsigned = hash >>> 0;
  return SYNTHETIC_PID_MIN + (unsigned % SYNTHETIC_PID_RANGE);
}

export interface BuildCanonicalGameInput {
  entry: ResolvedDetectableEntry;
  startMs: number;
  syntheticPid?: number;
}

/**
 * Constructs a strict CanonicalRunningGame object formatted for Discord's
 * RunningGameStore RUNNING_GAMES_CHANGE reducer and gamesSeen persistence.
 */
export function buildCanonicalRunningGame(
  input: BuildCanonicalGameInput,
): CanonicalRunningGame {
  const { entry, startMs } = input;
  const fallbackSlug = slugifyGameName(entry.canonicalName);
  const safePath = sanitizeRelativeExePath(entry.relPath) ?? {
    relPath: `${fallbackSlug}/${fallbackSlug}.exe`,
    exeName: `${fallbackSlug}.exe`,
  };

  const exePath = `c:/games/${entry.appId}/${safePath.relPath}`;
  const winPath = exePath.replace(/\//g, '\\');
  const argsSuffix =
    entry.arguments.length > 0
      ? ` ${entry.arguments
          .map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg))
          .join(' ')}`
      : '';
  const pid = input.syntheticPid ?? deriveSyntheticPid(entry.appId);

  return CanonicalRunningGameSchema.parse({
    id: entry.appId,
    name: entry.canonicalName,
    exeName: safePath.exeName,
    exePath,
    cmdLine: `"${winPath}"${argsSuffix}`,
    processName: entry.canonicalName,
    pid,
    pidPath: [pid],
    hidden: false,
    isLauncher: false,
    elevated: false,
    sandboxed: false,
    start: Math.floor(startMs),
    lastFocused: Math.max(1, Math.floor(startMs / 1000)),
    verified: entry.verified,
  });
}
```

---

## 4. Implementation: `src/native-engine/console-bridge-registry.ts`

Create `src/native-engine/console-bridge-registry.ts`:

```ts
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
```

---

## 5. Wiring Into Engine B Console Loopback Bridge

Connect `createRegisteredGamesController` inside the Electron WS handler and Console Bridge snippet:

1. **In Electron Main (`Engine B` server on `127.0.0.1:23210` / fallback `43210`):**
   - Resolve `const entry = detectableCatalog.resolve(appId, gameName)`.
   - Construct `const canonicalGame = buildCanonicalRunningGame({ entry, startMs })`.
   - Send `{ type: 'session_start', payload: { canonicalGame, syncMode } }` to the authenticated bridge client (note: `canonicalGame.pid` will also be reused by Phase 5's `DualEngineRouter` so `LOCAL_ACTIVITY_UPDATE` / `HardenedDiscordIpc` share the exact same `pid` and `application_id`).
2. **In the Console Bridge Snippet (inside Discord DevTools):**
   - Instantiate `registryController = createRegisteredGamesController({ dispatcher: FluxDispatcher, runningGameStore: RunningGameStore, priorityController, onSyncResult })`.
   - Forward `onSyncResult` back over the loopback WebSocket as `{ type: 'bridge:registered_games_result', payload: result }` for the **Live Signal Inspector**.
   - On `config_update` → call `registryController.setSyncMode(msg.registeredGamesSyncMode)`.
   - On `session_start` → call `void registryController.startSession(msg.canonicalGame)`.
   - On `session_stop` or `ws.onclose` → call `registryController.stopSession()` before `priorityController.uninstall()`.
3. **Important Live-Image Invariant Check:**
   - Do **not** emit a bare/empty `LOCAL_ACTIVITY_UPDATE` inside `console-bridge-registry.ts`. Keep `LOCAL_ACTIVITY_UPDATE` asset handling strictly separated (with memoized `ApplicationAssetUtils.fetchAssetIds` for custom URLs and omitted `assets.large_image` for default official catalog icons), which Phase 5 unifies inside `DualEngineRouter`.

---

## 6. Unit Tests: `src/native-engine/__tests__/console-bridge-registry.test.ts`

Create `src/native-engine/__tests__/console-bridge-registry.test.ts`:

```ts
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
```

---

## 7. Acceptance Criteria & Mandatory Verification Gate

Phase 4 is complete only when:
- [ ] `src/native-engine/canonical-running-game.ts` and `src/native-engine/console-bridge-registry.ts` are each `< 250 LOC`, strictly typed, and pass `pnpm run audit:safety`.
- [ ] Detectable games that land in `getGamesSeen(true)` skip `RUNNING_GAME_ADD_OVERRIDE` to retain Verified status.
- [ ] Unlisted / `executables: []` games trigger `RUNNING_GAME_ADD_OVERRIDE` only in `verified_and_override` mode.
- [ ] `stopSession()` never dispatches `RUNNING_GAME_DELETE_ENTRY`, keeping the game in Settings → Registered Games history.
- [ ] The full verification gate passes green:

```bash
pnpm typecheck
pnpm test
pnpm run release:verify:v4
pnpm run validate:packs
pnpm build
```
