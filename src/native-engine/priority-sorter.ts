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
