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
  cmdLine: '"c:\\\\games\\\\356875221078245376\\\\shooter\\\\binaries\\\\win64\\\\valorant-win64-shipping.exe"',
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
