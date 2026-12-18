import fuzzysort, { type KeysResults, type SnapshotKeys } from 'fuzzysort';
import type { GameActivityPack } from '@shared/pack-schema';
import { STUDIO_ACTIONS } from '@/actions/actionRegistry';
import type { StudioAction } from '@/actions/types';
import type {
  ActivitySearchItem,
  FlowSearchItem,
  GameCatalogItem,
  LibraryFilterMode,
} from '@/features/library/types';

export type PaletteScope = 'all' | 'actions' | 'live' | 'current-game';

export interface IndexedActionItem {
  action: StudioAction;
  keywordsJoined: string;
}

export interface PaletteQueryContext {
  activeGameId: string | null;
  selectedGameId: string | null;
}

export interface PaletteQueryResult {
  scope: PaletteScope;
  cleanQuery: string;
  isEmptyQuery: boolean;
  elapsedMs: number;
  totalIndexedGames: number;
  actions: KeysResults<IndexedActionItem> | null;
  activities: KeysResults<ActivitySearchItem> | null;
  games: KeysResults<GameCatalogItem> | null;
  zeroStateGames: GameCatalogItem[];
  zeroStateActions: StudioAction[];
  zeroStateFlows: FlowSearchItem[];
}

let actionsSnapshot: SnapshotKeys<IndexedActionItem> | null = null;
let activitiesSnapshot: SnapshotKeys<ActivitySearchItem> | null = null;
let gamesSnapshot: SnapshotKeys<GameCatalogItem> | null = null;
let allGamesRef: GameCatalogItem[] = [];
let allFlowsRef: FlowSearchItem[] = [];

function buildActionEntries(): IndexedActionItem[] {
  return STUDIO_ACTIONS.map((action) => ({
    action,
    keywordsJoined: [action.category, ...(action.keywords ?? [])].join(' '),
  }));
}

function buildPackEntries(
  packs: GameActivityPack[],
  gamesById: Map<string, GameCatalogItem>
): { activities: ActivitySearchItem[]; flows: FlowSearchItem[] } {
  const activities: ActivitySearchItem[] = [];
  const flows: FlowSearchItem[] = [];

  for (const pack of packs) {
    const item = gamesById.get(pack.gameId);
    const aliases = [
      pack.title,
      ...(pack.aliases.short ?? []),
      ...(pack.aliases.cn ?? []),
      ...(pack.aliases.jp ?? []),
      ...(pack.aliases.kr ?? []),
    ].join(' ');
    const clusterBadge = item?.clusterBadge ?? null;
    const packTier = item?.packTier ?? 'curated';

    for (const act of pack.activities) {
      const slotTerms: string[] = [];
      const defaultSlots: Record<string, string> = {};
      for (const [k, slot] of Object.entries(act.slots)) {
        defaultSlots[k] = slot.defaultValue;
        slotTerms.push(slot.label, ...slot.options);
      }
      const soloLocked = Boolean(
        act.party?.soloRequiredOptions?.some((opt) =>
          Object.values(defaultSlots).includes(opt)
        )
      );
      activities.push({
        id: `${pack.gameId}:${act.id}`,
        gameId: pack.gameId,
        gameTitle: pack.title,
        activityId: act.id,
        activityLabel: act.label,
        compositeTarget: `${aliases} · ${act.label} · ${act.category} · ${slotTerms.join(' ')}`,
        pillars: act.socialPillars,
        clusterBadge,
        packTier,
        slots: defaultSlots,
        soloLocked,
      });
    }

    for (const flow of pack.sessionFlows) {
      flows.push({
        id: `${pack.gameId}:flow:${flow.id}`,
        gameId: pack.gameId,
        gameTitle: pack.title,
        flowId: flow.id,
        flowName: flow.name,
        stepCount: flow.steps.length,
        compositeTarget: `${aliases} · ${flow.name}`,
      });
    }
  }

  return { activities, flows };
}

export function rebuildSearchSnapshots(
  games: GameCatalogItem[],
  packs: GameActivityPack[]
): void {
  fuzzysort.cleanup();
  allGamesRef = games;
  const gamesById = new Map(games.map((g) => [g.id, g]));
  const { activities, flows } = buildPackEntries(packs, gamesById);
  allFlowsRef = flows;

  actionsSnapshot = fuzzysort.snapshot(buildActionEntries(), {
    keys: [(x) => x.action.label, 'keywordsJoined'],
  });
  activitiesSnapshot = fuzzysort.snapshot(activities, {
    keys: ['activityLabel', 'gameTitle', 'compositeTarget'],
  });
  gamesSnapshot = fuzzysort.snapshot(games, {
    keys: ['title', 'aliasesJoined', 'genreArchetype'],
  });
}

export function parsePaletteScope(rawQuery: string): {
  scope: PaletteScope;
  cleanQuery: string;
} {
  const trimmed = rawQuery.trimStart();
  if (trimmed.startsWith('>')) {
    return { scope: 'actions', cleanQuery: trimmed.slice(1).trim() };
  }
  if (trimmed.startsWith('@')) {
    return { scope: 'live', cleanQuery: trimmed.slice(1).trim() };
  }
  if (trimmed.startsWith('/')) {
    return { scope: 'current-game', cleanQuery: trimmed.slice(1).trim() };
  }
  return { scope: 'all', cleanQuery: trimmed.trim() };
}

function scoreBoostForGame(item: GameCatalogItem, ctx: PaletteQueryContext): number {
  let boost = 0;
  if (item.packTier === 'user') boost += 0.12;
  else if (item.isCurated) boost += 0.08;
  if (item.id === ctx.activeGameId) boost += 0.1;
  if (item.isPinned) boost += 0.06;
  return boost;
}

export function queryCommandPalette(
  rawQuery: string,
  ctx: PaletteQueryContext
): PaletteQueryResult {
  const start = performance.now();
  const { scope, cleanQuery } = parsePaletteScope(rawQuery);

  if (!cleanQuery) {
    const pinned = allGamesRef.filter((g) => g.isPinned || g.id === ctx.activeGameId);
    const fallback = allGamesRef.filter((g) => g.isCurated);
    const zeroStateGames = [...pinned, ...fallback.filter((f) => !pinned.includes(f))].slice(0, 5);
    const quickIds = new Set([
      'presence.toggleManualLock',
      'presence.toggleYieldNative',
      'ui.openMiniMode',
      'theme.cycle',
    ]);
    return {
      scope,
      cleanQuery,
      isEmptyQuery: true,
      elapsedMs: performance.now() - start,
      totalIndexedGames: allGamesRef.length,
      actions: null,
      activities: null,
      games: null,
      zeroStateGames,
      zeroStateActions: STUDIO_ACTIONS.filter((a) => quickIds.has(a.id)),
      zeroStateFlows: allFlowsRef.slice(0, 3),
    };
  }

  let actions: KeysResults<IndexedActionItem> | null = null;
  let activities: KeysResults<ActivitySearchItem> | null = null;
  let games: KeysResults<GameCatalogItem> | null = null;

  if ((scope === 'all' || scope === 'actions') && actionsSnapshot) {
    actions = fuzzysort.go(cleanQuery, actionsSnapshot, {
      limit: scope === 'actions' ? 20 : 5,
      threshold: 0.3,
    });
  }

  if ((scope === 'all' || scope === 'current-game') && activitiesSnapshot) {
    const targetGameId = ctx.selectedGameId ?? ctx.activeGameId;
    activities = fuzzysort.go(cleanQuery, activitiesSnapshot, {
      limit: scope === 'current-game' ? 20 : 12,
      threshold: 0.35,
      scoreFn: (r) => {
        if (scope === 'current-game' && targetGameId && r.obj.gameId !== targetGameId) {
          return 0;
        }
        const tierBoost = r.obj.packTier === 'user' ? 0.12 : 0.08;
        const activeBoost = r.obj.gameId === ctx.activeGameId ? 0.1 : 0;
        return r.score + tierBoost + activeBoost;
      },
    });
  }

  if ((scope === 'all' || scope === 'live') && gamesSnapshot) {
    games = fuzzysort.go(cleanQuery, gamesSnapshot, {
      limit: 20,
      threshold: 0.35,
      scoreFn: (r) => {
        if (scope === 'live' && !r.obj.isLiveAuto) return 0;
        return r.score + scoreBoostForGame(r.obj, ctx);
      },
    });
  }

  return {
    scope,
    cleanQuery,
    isEmptyQuery: false,
    elapsedMs: performance.now() - start,
    totalIndexedGames: allGamesRef.length,
    actions,
    activities,
    games,
    zeroStateGames: [],
    zeroStateActions: [],
    zeroStateFlows: [],
  };
}

export function filterGamesWithIndex(
  items: GameCatalogItem[],
  query: string,
  mode: LibraryFilterMode,
  ctx: PaletteQueryContext
): GameCatalogItem[] {
  const byMode = (item: GameCatalogItem): boolean => {
    if (mode === 'flagship') return item.isCurated || item.packTier === 'user';
    if (mode === 'live') return item.isLiveAuto;
    if (mode === 'pinned') return item.isPinned || item.id === ctx.activeGameId;
    return true;
  };

  const trimmed = query.trim();
  if (!trimmed || !gamesSnapshot) {
    return mode === 'all' ? items : items.filter(byMode);
  }

  const hits = fuzzysort.go(trimmed, gamesSnapshot, {
    limit: 200,
    threshold: 0.35,
    scoreFn: (r) => {
      if (!byMode(r.obj)) return 0;
      return r.score + scoreBoostForGame(r.obj, ctx);
    },
  });
  return hits.map((h) => h.obj);
}
