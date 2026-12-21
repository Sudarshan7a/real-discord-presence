# N10 — Phase 3: Engine B Five-Store Activity Priority Engine

**Track:** Track A (Activity Priority)  
**Depends On:** Phase 0 (`src/native-engine/priority-registry-types.ts`)  
**Runtime Impact:** Upgrades Engine B's Console Loopback Bridge so active emulated games take index `0` across Discord's local UI and outgoing Gateway `PRESENCE_UPDATE` payloads, while staying safe under React 18 `useSyncExternalStore` and degrading cleanly if Discord renames an internal store export.

---

## 1. Engineering Constraints Solved in This Phase

1. **Five-Store Consistency:** Patching `LocalActivityStore.getActivities()` alone often leaves stale ordering in profile popouts or the server member list. Wrapping all five Discord client store surfaces together keeps local rendering and outgoing presence aligned:
   - `LocalActivityStore.getActivities` (feeds `SelfPresenceStore` before outgoing Gateway `PRESENCE_UPDATE`)
   - `LocalActivityStore.getPrimaryActivity` (selects the primary non-custom activity)
   - `SelfPresenceStore.getActivities` (self-presence projection)
   - `PresenceStore.getActivities(userId)` (scoped strictly to `userId === currentUserId`)
   - `RunningGameStore` (`getRunningGames`, `getVisibleGame`, `getVisibleRunningGames`, `getGameForPID`, `getRunningDiscordApplicationIds`)
2. **React 18 `useSyncExternalStore` Stability:** Returning a newly allocated array (`[...list].sort(...)`) on every store read causes React 18 re-render loops. Both activity sorting and `RunningGameStore` prepending must short-circuit when unchanged and memoize output arrays by content signature.
3. **Custom Status & Competing App Handling:** `type: 4` (Custom Status) and `type: 6` (Hang Status) remain preserved even in `exclusive` mode, while user-listed competing apps (such as `Freebuff` or `Visual Studio Code`) are demoted below games in `top_priority` mode and filtered out in `exclusive` mode.
4. **Zero `QuestsStore` Interaction & Clean Unpatch:** Every wrapped method saves its original reference so bridge disconnect or session teardown restores Discord's stores with zero leaked timers or dangling closures.

---

## 2. Files to Create / Update

| Action | Path | Purpose |
|---|---|---|
| **Create** | `src/native-engine/priority-sorter.ts` | Pure, React-18-memoized activity ranker & `RunningGameStore` list prepender (~145 LOC) |
| **Create** | `src/native-engine/console-bridge-priority.ts` | Five-store hook installer, 30s `lastFocused` keepalive, degradation status reporter, and clean restorer (~235 LOC) |
| **Update** | Existing Engine B Console Bridge snippet builder (`src/native-engine/console-bridge-snippet.ts` or equivalent) | Bundle/embed `installPriorityHooks` via `esbuild` and forward `bridge:store_hook_status` over `127.0.0.1` WS |
| **Create** | `src/native-engine/__tests__/console-bridge-priority.test.ts` | Unit tests for referential identity, 5-store behavior, partial store degradation, and full restore |

---

## 3. Implementation: `src/native-engine/priority-sorter.ts`

Create `src/native-engine/priority-sorter.ts`:

```ts
import type {
  ActivityPriorityMode,
  CanonicalRunningGame,
} from './priority-registry-types';

export interface DiscordActivityLike {
  type?: number;
  application_id?: string | null;
  name?: string | null;
  details?: string | null;
  state?: string | null;
  timestamps?: {
    start?: number;
    end?: number;
  };
  [key: string]: unknown;
}

export interface RunningGameLike {
  id?: string | null;
  pid?: number;
  name?: string;
  exePath?: string;
  lastFocused?: number;
  hidden?: boolean;
  isLauncher?: boolean;
  [key: string]: unknown;
}

export interface PriorityRuntimeState {
  mode: ActivityPriorityMode;
  activeAppId: string | null;
  activeGame: CanonicalRunningGame | null;
  suppressedNamesLower: ReadonlySet<string>;
}

const MAX_CACHE_ENTRIES = 16;

export function isNonPrimaryStatusType(type: number | undefined): boolean {
  return type === 4 || type === 6; // 4 = Custom Status, 6 = Hang Status
}

export function isMatchingEmulatedActivity(
  activity: DiscordActivityLike | null | undefined,
  activeAppId: string | null,
): boolean {
  if (!activity || !activeAppId) return false;
  if (isNonPrimaryStatusType(activity.type)) return false;
  return String(activity.application_id ?? '') === activeAppId;
}

export function rankActivity(
  activity: DiscordActivityLike | null | undefined,
  activeAppId: string | null,
  suppressedNamesLower: ReadonlySet<string>,
): number {
  if (!activity) return 99;
  if (isNonPrimaryStatusType(activity.type)) return 50;
  if (isMatchingEmulatedActivity(activity, activeAppId)) return -1;

  const lowerName = (activity.name ?? '').trim().toLowerCase();
  if (lowerName && suppressedNamesLower.has(lowerName)) return 40;

  switch (activity.type) {
    case 0:
      return 0; // Playing
    case 1:
      return 1; // Streaming
    case 5:
      return 2; // Competing
    case 3:
      return 3; // Watching
    case 2:
      return 4; // Listening (Spotify)
    default:
      return 10;
  }
}

function buildActivitySignature(list: readonly DiscordActivityLike[]): string {
  return list
    .map(
      (a) =>
        `${a.type ?? ''}:${a.application_id ?? ''}:${a.name ?? ''}:${a.details ?? ''}:${a.state ?? ''}:${a.timestamps?.start ?? ''}:${a.timestamps?.end ?? ''}`,
    )
    .join('|');
}

function buildGameListSignature(list: readonly RunningGameLike[]): string {
  return list
    .map((g) => `${g.id ?? ''}:${g.pid ?? ''}:${g.exePath ?? ''}:${g.lastFocused ?? ''}`)
    .join('|');
}

/**
 * Memoized sorter/prepender that preserves array reference equality across
 * identical store snapshots so React 18 useSyncExternalStore never thrashes.
 */
export class MemoizedPriorityProjector {
  private readonly activityCache = new Map<
    string,
    { sig: string; out: DiscordActivityLike[] }
  >();
  private readonly gameCache = new Map<
    string,
    { sig: string; out: RunningGameLike[] }
  >();

  clear(): void {
    this.activityCache.clear();
    this.gameCache.clear();
  }

  projectActivities(
    list: DiscordActivityLike[],
    cacheKey: string,
    state: PriorityRuntimeState,
  ): DiscordActivityLike[] {
    if (!Array.isArray(list) || list.length === 0) return list;
    if (state.mode === 'merged' || !state.activeAppId) return list;

    let working = list;
    if (state.mode === 'exclusive') {
      const filtered = list.filter(
        (act) =>
          isNonPrimaryStatusType(act?.type) ||
          isMatchingEmulatedActivity(act, state.activeAppId),
      );
      if (filtered.length !== list.length) {
        working = filtered;
      }
    }

    if (working.length <= 1) {
      if (working === list) return list;
      return this.memoizeActivityList(cacheKey, working);
    }

    const ranked = working.map((item, idx) => ({
      item,
      idx,
      rank: rankActivity(item, state.activeAppId, state.suppressedNamesLower),
    }));

    let alreadyOrdered = working === list;
    if (alreadyOrdered) {
      for (let i = 1; i < ranked.length; i += 1) {
        if (ranked[i - 1]!.rank > ranked[i]!.rank) {
          alreadyOrdered = false;
          break;
        }
      }
    }
    if (alreadyOrdered) return list;

    ranked.sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.idx - b.idx));
    const sorted = ranked.map((entry) => entry.item);
    return this.memoizeActivityList(cacheKey, sorted);
  }

  selectPrimaryActivity(
    list: DiscordActivityLike[],
    state: PriorityRuntimeState,
  ): DiscordActivityLike | null {
    const projected = this.projectActivities(list, 'primary', state);
    for (const act of projected) {
      if (act && !isNonPrimaryStatusType(act.type)) {
        return act;
      }
    }
    return null;
  }

  projectRunningGames(
    realGames: RunningGameLike[],
    cacheKey: string,
    state: PriorityRuntimeState,
  ): RunningGameLike[] {
    const active = state.activeGame;
    if (!active) return realGames;

    const base = Array.isArray(realGames) ? realGames : [];
    const next: RunningGameLike[] =
      state.mode === 'exclusive'
        ? [active]
        : [
            active,
            ...base.filter(
              (g) =>
                g &&
                g.pid !== active.pid &&
                !(g.id && String(g.id) === String(active.id)),
            ),
          ];

    const sig = buildGameListSignature(next);
    const cached = this.gameCache.get(cacheKey);
    if (cached && cached.sig === sig) {
      return cached.out;
    }

    if (this.gameCache.size >= MAX_CACHE_ENTRIES) {
      this.gameCache.clear();
    }
    this.gameCache.set(cacheKey, { sig, out: next });
    return next;
  }

  private memoizeActivityList(
    cacheKey: string,
    out: DiscordActivityLike[],
  ): DiscordActivityLike[] {
    const sig = buildActivitySignature(out);
    const cached = this.activityCache.get(cacheKey);
    if (cached && cached.sig === sig) {
      return cached.out;
    }

    if (this.activityCache.size >= MAX_CACHE_ENTRIES) {
      this.activityCache.clear();
    }
    this.activityCache.set(cacheKey, { sig, out });
    return out;
  }
}
```

---

## 4. Implementation: `src/native-engine/console-bridge-priority.ts`

Create `src/native-engine/console-bridge-priority.ts`:

```ts
import {
  MemoizedPriorityProjector,
  type DiscordActivityLike,
  type PriorityRuntimeState,
  type RunningGameLike,
} from './priority-sorter';
import type {
  ActivityPriorityMode,
  BridgeStoreHookStatus,
  CanonicalRunningGame,
  DiscordStoreHookKey,
} from './priority-registry-types';

export interface DiscordLocalActivityStoreLike {
  getActivities?: () => DiscordActivityLike[];
  getPrimaryActivity?: () => DiscordActivityLike | null | undefined;
}

export interface DiscordSelfPresenceStoreLike {
  getActivities?: () => DiscordActivityLike[];
}

export interface DiscordPresenceStoreLike {
  getActivities?: (userId: string) => DiscordActivityLike[];
}

export interface DiscordRunningGameStoreLike {
  getRunningGames?: () => RunningGameLike[];
  getVisibleGame?: () => RunningGameLike | null | undefined;
  getVisibleRunningGames?: () => RunningGameLike[];
  getGameForPID?: (pid: number) => RunningGameLike | null | undefined;
  getRunningDiscordApplicationIds?: () => string[];
}

export interface DiscordUserStoreLike {
  getCurrentUser?: () => { id?: string } | null | undefined;
}

export interface DiscordPriorityStores {
  LocalActivityStore?: DiscordLocalActivityStoreLike;
  SelfPresenceStore?: DiscordSelfPresenceStoreLike;
  PresenceStore?: DiscordPresenceStoreLike;
  RunningGameStore?: DiscordRunningGameStoreLike;
  UserStore?: DiscordUserStoreLike;
}

export interface PriorityHookControllerOptions {
  keepaliveMs?: number;
  nowMs?: () => number;
  onStatusChange?: (status: BridgeStoreHookStatus) => void;
}

export interface PriorityHookController {
  updateConfig(config: {
    mode: ActivityPriorityMode;
    suppressedAppNames: readonly string[];
  }): void;
  setActiveGame(game: CanonicalRunningGame | null): void;
  bumpLastFocused(): void;
  getHookStatus(): BridgeStoreHookStatus;
  uninstall(): void;
}

const ALL_STORE_HOOK_KEYS: readonly DiscordStoreHookKey[] = [
  'LocalActivityStore.getActivities',
  'LocalActivityStore.getPrimaryActivity',
  'SelfPresenceStore.getActivities',
  'PresenceStore.getActivities',
  'RunningGameStore',
];

/**
 * Installs feature-detected, React-18-safe priority wrappers across Discord's
 * five activity & running-game stores. Never touches QuestsStore or tokens.
 */
export function installPriorityHooks(
  stores: DiscordPriorityStores,
  options: PriorityHookControllerOptions = {},
): PriorityHookController {
  const nowMs = options.nowMs ?? (() => Date.now());
  const keepaliveMs = options.keepaliveMs ?? 30_000;
  const projector = new MemoizedPriorityProjector();
  const restores: Array<() => void> = [];
  const hookedSet = new Set<DiscordStoreHookKey>();

  const state: PriorityRuntimeState = {
    mode: 'merged',
    activeAppId: null,
    activeGame: null,
    suppressedNamesLower: new Set<string>(),
  };

  let installed = true;

  function patchMethod<T extends object, K extends keyof T>(
    target: T | undefined,
    key: K,
    replacement: T[K],
  ): boolean {
    if (!target || typeof target[key] !== 'function') return false;
    const original = target[key];
    target[key] = replacement;
    restores.push(() => {
      target[key] = original;
    });
    return true;
  }

  // 1. LocalActivityStore.getActivities
  if (stores.LocalActivityStore?.getActivities) {
    const orig = stores.LocalActivityStore.getActivities;
    const ok = patchMethod(stores.LocalActivityStore, 'getActivities', function (
      this: DiscordLocalActivityStoreLike,
    ) {
      const list = orig.call(this);
      return projector.projectActivities(list, 'local', state);
    });
    if (ok) hookedSet.add('LocalActivityStore.getActivities');
  }

  // 2. LocalActivityStore.getPrimaryActivity
  if (stores.LocalActivityStore?.getPrimaryActivity) {
    const origPrimary = stores.LocalActivityStore.getPrimaryActivity;
    const ok = patchMethod(stores.LocalActivityStore, 'getPrimaryActivity', function (
      this: DiscordLocalActivityStoreLike,
    ) {
      if (state.mode === 'merged' || !state.activeAppId) {
        return origPrimary.call(this);
      }
      const list = this.getActivities ? this.getActivities() : [];
      return projector.selectPrimaryActivity(list, state) ?? origPrimary.call(this);
    });
    if (ok) hookedSet.add('LocalActivityStore.getPrimaryActivity');
  }

  // 3. SelfPresenceStore.getActivities
  if (stores.SelfPresenceStore?.getActivities) {
    const orig = stores.SelfPresenceStore.getActivities;
    const ok = patchMethod(stores.SelfPresenceStore, 'getActivities', function (
      this: DiscordSelfPresenceStoreLike,
    ) {
      const list = orig.call(this);
      return projector.projectActivities(list, 'self', state);
    });
    if (ok) hookedSet.add('SelfPresenceStore.getActivities');
  }

  // 4. PresenceStore.getActivities (strictly scoped to currentUserId)
  if (stores.PresenceStore?.getActivities) {
    const orig = stores.PresenceStore.getActivities;
    const ok = patchMethod(stores.PresenceStore, 'getActivities', function (
      this: DiscordPresenceStoreLike,
      userId: string,
    ) {
      const list = orig.call(this, userId);
      const currentUserId = stores.UserStore?.getCurrentUser?.()?.id;
      if (!currentUserId || userId !== currentUserId) {
        return list;
      }
      return projector.projectActivities(list, `presence:${userId}`, state);
    });
    if (ok) hookedSet.add('PresenceStore.getActivities');
  }

  // 5. RunningGameStore (prepend active emulated game + memoize lists)
  const rgs = stores.RunningGameStore;
  if (rgs) {
    let rgsPatched = 0;

    if (rgs.getRunningGames) {
      const orig = rgs.getRunningGames;
      if (
        patchMethod(rgs, 'getRunningGames', function (this: DiscordRunningGameStoreLike) {
          return projector.projectRunningGames(orig.call(this), 'rgs:all', state);
        })
      ) {
        rgsPatched += 1;
      }
    }

    if (rgs.getVisibleRunningGames) {
      const orig = rgs.getVisibleRunningGames;
      if (
        patchMethod(rgs, 'getVisibleRunningGames', function (
          this: DiscordRunningGameStoreLike,
        ) {
          return projector.projectRunningGames(orig.call(this), 'rgs:visible', state);
        })
      ) {
        rgsPatched += 1;
      }
    }

    if (rgs.getVisibleGame) {
      const orig = rgs.getVisibleGame;
      if (
        patchMethod(rgs, 'getVisibleGame', function (this: DiscordRunningGameStoreLike) {
          if (state.activeGame) return state.activeGame;
          return orig.call(this);
        })
      ) {
        rgsPatched += 1;
      }
    }

    if (rgs.getGameForPID) {
      const orig = rgs.getGameForPID;
      if (
        patchMethod(rgs, 'getGameForPID', function (
          this: DiscordRunningGameStoreLike,
          pid: number,
        ) {
          if (state.activeGame && pid === state.activeGame.pid) {
            return state.activeGame;
          }
          return orig.call(this, pid);
        })
      ) {
        rgsPatched += 1;
      }
    }

    if (rgs.getRunningDiscordApplicationIds) {
      const orig = rgs.getRunningDiscordApplicationIds;
      if (
        patchMethod(rgs, 'getRunningDiscordApplicationIds', function (
          this: DiscordRunningGameStoreLike,
        ) {
          const ids = orig.call(this);
          if (!state.activeAppId) return ids;
          if (state.mode === 'exclusive') return [state.activeAppId];
          if (ids[0] === state.activeAppId) return ids;
          return [state.activeAppId, ...ids.filter((id) => id !== state.activeAppId)];
        })
      ) {
        rgsPatched += 1;
      }
    }

    if (rgsPatched > 0) {
      hookedSet.add('RunningGameStore');
    }
  }

  function buildStatus(): BridgeStoreHookStatus {
    const hookedStores = ALL_STORE_HOOK_KEYS.filter((k) => hookedSet.has(k));
    const missingStores = ALL_STORE_HOOK_KEYS.filter((k) => !hookedSet.has(k));
    return {
      connected: installed,
      hookedStores,
      missingStores,
      priorityMode: state.mode,
      updatedAtMs: nowMs(),
    };
  }

  function emitStatus(): void {
    options.onStatusChange?.(buildStatus());
  }

  function bumpLastFocused(): void {
    if (!installed || !state.activeGame) return;
    // Update timestamp in memory without triggering redundant LOCAL_ACTIVITY_UPDATE traffic
    state.activeGame = {
      ...state.activeGame,
      lastFocused: Math.floor(nowMs() / 1000),
    };
  }

  const keepaliveTimer = setInterval(() => {
    bumpLastFocused();
  }, keepaliveMs);
  if (typeof keepaliveTimer.unref === 'function') {
    keepaliveTimer.unref();
  }

  emitStatus();

  return {
    updateConfig(config) {
      state.mode = config.mode;
      state.suppressedNamesLower = new Set(
        config.suppressedAppNames.map((n) => n.trim().toLowerCase()).filter(Boolean),
      );
      projector.clear();
      emitStatus();
    },

    setActiveGame(game) {
      state.activeGame = game;
      state.activeAppId = game ? game.id : null;
      projector.clear();
    },

    bumpLastFocused,

    getHookStatus: buildStatus,

    uninstall() {
      if (!installed) return;
      installed = false;
      clearInterval(keepaliveTimer);
      for (let i = restores.length - 1; i >= 0; i -= 1) {
        restores[i]!();
      }
      restores.length = 0;
      state.activeGame = null;
      state.activeAppId = null;
      projector.clear();
      emitStatus();
    },
  };
}
```

---

## 5. Wiring Into Engine B Console Loopback Bridge

Integrate `installPriorityHooks` into your existing Console Bridge snippet generator (bundled via `esbuild` with `format: 'iife'` so TypeScript stays the single source of truth):

1. **Resolve the five stores safely via Discord's Webpack lookup:**
   - Look up `LocalActivityStore`, `SelfPresenceStore`, `PresenceStore`, `RunningGameStore`, and `UserStore` using your existing `findStore(name)` helper (never hard-crash if a store is missing—pass `undefined` so `installPriorityHooks` reports it under `missingStores`).
2. **Send `bridge:store_hook_status` over the authenticated `127.0.0.1` WebSocket:**
   - Inside `onStatusChange(status)`, post `{ type: 'bridge:store_hook_status', payload: status }` to the local Electron WS server (`127.0.0.1:23210` / fallback `43210`).
3. **Sync config & teardown on WS lifecycle:**
   - On `config_update` message from Electron → call `priorityController.updateConfig(...)`.
   - On `ws.onclose` or user disconnect → call `priorityController.uninstall()` so Discord's stores return cleanly to their original methods.

---

## 6. Unit Tests: `src/native-engine/__tests__/console-bridge-priority.test.ts`

Create `src/native-engine/__tests__/console-bridge-priority.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  installPriorityHooks,
  type DiscordPriorityStores,
} from '../console-bridge-priority';
import type { DiscordActivityLike, RunningGameLike } from '../priority-sorter';
import type {
  BridgeStoreHookStatus,
  CanonicalRunningGame,
} from '../priority-registry-types';

const SAMPLE_GAME: CanonicalRunningGame = {
  id: '356875221078245376',
  name: 'VALORANT',
  exeName: 'valorant-win64-shipping.exe',
  exePath: 'c:/games/356875221078245376/shooter/binaries/win64/valorant-win64-shipping.exe',
  cmdLine: '"c:\\games\\356875221078245376\\shooter\\binaries\\win64\\valorant-win64-shipping.exe"',
  processName: 'VALORANT',
  pid: 915001,
  pidPath: [915001],
  hidden: false,
  isLauncher: false,
  elevated: false,
  sandboxed: false,
  start: 1_766_200_000_000,
  lastFocused: 1_766_200_000,
  verified: true,
};

afterEach(() => {
  vi.useRealTimers();
});

function createMockStores(
  activities: DiscordActivityLike[],
  realGames: RunningGameLike[] = [],
): DiscordPriorityStores {
  const localStore = {
    getActivities: () => activities,
    getPrimaryActivity: () => activities[0] ?? null,
  };
  return {
    LocalActivityStore: localStore,
    SelfPresenceStore: { getActivities: () => activities },
    PresenceStore: { getActivities: () => activities },
    UserStore: { getCurrentUser: () => ({ id: 'user-self' }) },
    RunningGameStore: {
      getRunningGames: () => realGames,
      getVisibleRunningGames: () => realGames,
      getVisibleGame: () => realGames[0] ?? null,
      getGameForPID: (pid: number) => realGames.find((g) => g.pid === pid) ?? null,
      getRunningDiscordApplicationIds: () =>
        realGames.map((g) => g.id).filter((id): id is string => Boolean(id)),
    },
  };
}

describe('console-bridge-priority', () => {
  it('hoists emulated game to index 0, demotes suppressed apps, and preserves Custom Status', () => {
    const rawActivities: DiscordActivityLike[] = [
      { type: 4, name: 'Custom Status', state: 'Grinding' },
      { type: 0, application_id: '999999999999999999', name: 'Freebuff' },
      { type: 2, application_id: '888888888888888888', name: 'Spotify' },
      { type: 0, application_id: SAMPLE_GAME.id, name: 'VALORANT', details: 'Ranked' },
    ];
    const stores = createMockStores(rawActivities);
    const statuses: BridgeStoreHookStatus[] = [];

    const controller = installPriorityHooks(stores, {
      onStatusChange: (s) => statuses.push(s),
    });

    expect(controller.getHookStatus().hookedStores).toHaveLength(5);
    expect(controller.getHookStatus().missingStores).toEqual([]);

    controller.updateConfig({
      mode: 'top_priority',
      suppressedAppNames: ['Freebuff'],
    });
    controller.setActiveGame(SAMPLE_GAME);

    const localFirst = stores.LocalActivityStore!.getActivities!();
    expect(localFirst.map((a) => a.name)).toEqual([
      'VALORANT',
      'Spotify',
      'Freebuff',
      'Custom Status',
    ]);

    // React 18 useSyncExternalStore check: identical snapshot must return the EXACT same reference
    const localSecond = stores.LocalActivityStore!.getActivities!();
    expect(localSecond).toBe(localFirst);

    // Primary activity skips Custom Status and picks VALORANT
    expect(stores.LocalActivityStore!.getPrimaryActivity!()?.name).toBe('VALORANT');

    // PresenceStore reorders for self, passes through untouched for other users
    expect(stores.PresenceStore!.getActivities!('user-self')[0]?.name).toBe('VALORANT');
    expect(stores.PresenceStore!.getActivities!('other-user')).toBe(rawActivities);

    controller.uninstall();
  });

  it('filters competing apps in exclusive mode while keeping Custom and Hang Status', () => {
    const rawActivities: DiscordActivityLike[] = [
      { type: 4, name: 'Custom Status' },
      { type: 6, name: 'Hang Status' },
      { type: 0, application_id: '999999999999999999', name: 'Freebuff' },
      { type: 2, application_id: '888888888888888888', name: 'Spotify' },
      { type: 0, application_id: SAMPLE_GAME.id, name: 'VALORANT' },
    ];
    const realGames: RunningGameLike[] = [
      { id: '777777777777777777', pid: 4000, name: 'Real Background Game' },
    ];
    const stores = createMockStores(rawActivities, realGames);
    const controller = installPriorityHooks(stores);

    controller.updateConfig({ mode: 'exclusive', suppressedAppNames: [] });
    controller.setActiveGame(SAMPLE_GAME);

    expect(stores.SelfPresenceStore!.getActivities!().map((a) => a.name)).toEqual([
      'VALORANT',
      'Custom Status',
      'Hang Status',
    ]);
    expect(stores.RunningGameStore!.getRunningGames!().map((g) => g.name)).toEqual([
      'VALORANT',
    ]);
    expect(stores.RunningGameStore!.getRunningDiscordApplicationIds!()).toEqual([
      SAMPLE_GAME.id,
    ]);

    controller.uninstall();
  });

  it('bumps lastFocused on keepalive, degrades gracefully on missing stores, and restores cleanly', () => {
    vi.useFakeTimers();
    let clock = 1_766_200_000_000;

    const origLocalGet = vi.fn(() => [
      { type: 2, name: 'Spotify' },
      { type: 0, application_id: SAMPLE_GAME.id, name: 'VALORANT' },
    ]);
    const origVisible = vi.fn(() => null);

    const partialStores: DiscordPriorityStores = {
      LocalActivityStore: { getActivities: origLocalGet },
      RunningGameStore: { getVisibleGame: origVisible },
      // SelfPresenceStore, PresenceStore, and getPrimaryActivity intentionally omitted
    };

    const controller = installPriorityHooks(partialStores, {
      keepaliveMs: 30_000,
      nowMs: () => clock,
    });

    const status = controller.getHookStatus();
    expect(status.hookedStores).toEqual([
      'LocalActivityStore.getActivities',
      'RunningGameStore',
    ]);
    expect(status.missingStores).toEqual([
      'LocalActivityStore.getPrimaryActivity',
      'SelfPresenceStore.getActivities',
      'PresenceStore.getActivities',
    ]);

    controller.setActiveGame(SAMPLE_GAME);
    clock += 30_000;
    vi.advanceTimersByTime(30_000);
    expect(partialStores.RunningGameStore!.getVisibleGame!()?.lastFocused).toBe(
      1_766_200_030,
    );

    // Uninstall restores original function references exactly
    controller.uninstall();
    expect(partialStores.LocalActivityStore!.getActivities).toBe(origLocalGet);
    expect(partialStores.RunningGameStore!.getVisibleGame).toBe(origVisible);
    expect(controller.getHookStatus().connected).toBe(false);
  });
});
```

---

## 7. Acceptance Criteria & Mandatory Verification Gate

Phase 3 is complete only when:
- [ ] `src/native-engine/priority-sorter.ts` and `src/native-engine/console-bridge-priority.ts` are each `< 250 LOC`, strictly typed, and have zero `QuestsStore` or token access.
- [ ] Repeated calls to patched store getters with identical activity data return the exact same array reference (`toBe`), preventing React 18 `useSyncExternalStore` render loops.
- [ ] Missing or renamed Discord stores are recorded under `missingStores` without throwing.
- [ ] `uninstall()` restores every original Discord store method cleanly.
- [ ] The full verification gate passes green:

```bash
pnpm typecheck
pnpm test
pnpm run release:verify:v4
pnpm run validate:packs
pnpm build
```
