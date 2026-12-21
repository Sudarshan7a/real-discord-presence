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
