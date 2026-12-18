import { useEffect, useMemo, useState } from 'react';
import { repairDiscordAppId, resolveGameIconUrl } from '@shared/bundled-icons';
import type { CatalogGame } from '@shared/types';
import { rebuildSearchSnapshots, filterGamesWithIndex } from '@/features/command/searchIndex';
import {
  type GameCatalogItem,
  type LibraryFilterMode,
  sanitizeHttpsUrl,
} from '@/features/library/types';
import { mapCluster } from '@/store/presenceTypes';
import { usePresenceStore } from '@/store/usePresenceStore';
import { useShellStore } from '@/store/useShellStore';

function buildMergedCatalog(
  savedGames: ReturnType<typeof usePresenceStore.getState>['games'],
  packs: ReturnType<typeof usePresenceStore.getState>['packs'],
  catalogGames: CatalogGame[],
  activeGameId: string | null
): GameCatalogItem[] {
  const byId = new Map<string, GameCatalogItem>();
  const savedByClientId = new Map(
    savedGames.filter((g) => g.clientId).map((g) => [repairDiscordAppId(g.clientId), g])
  );
  const catalogByClientId = new Map(catalogGames.map((c) => [c.id, c]));
  const packByClientId = new Map<string, (typeof packs)[number]>();
  for (const pack of packs) {
    const cleanApp = repairDiscordAppId(pack.discordAppId);
    if (cleanApp && !packByClientId.has(cleanApp)) {
      packByClientId.set(cleanApp, pack);
    }
  }

  for (const pack of packs) {
    const cleanAppId = repairDiscordAppId(pack.discordAppId);
    const saved = savedGames.find((g) => g.id === pack.gameId) ?? savedByClientId.get(cleanAppId);
    const cat = catalogByClientId.get(cleanAppId);
    const rawCluster = mapCluster(pack.primaryCluster);
    const clusterBadge = rawCluster && rawCluster !== 'manual' ? rawCluster : null;
    const aliases = [
      ...(pack.aliases.short ?? []),
      ...(pack.aliases.cn ?? []),
      ...(pack.aliases.jp ?? []),
      ...(pack.aliases.kr ?? []),
      ...(cat?.aliases ?? []),
    ];
    byId.set(pack.gameId, {
      id: pack.gameId,
      title: saved?.customNameOverride || pack.title,
      clientId: pack.discordAppId,
      iconUrl: sanitizeHttpsUrl(
        resolveGameIconUrl(pack.gameId, pack.discordAppId, saved?.iconUrl ?? cat?.iconUrl)
      ),
      aliases,
      aliasesJoined: aliases.join(' '),
      genreArchetype: pack.genre ?? 'Curated',
      clusterBadge,
      packTier: 'curated',
      isCurated: true,
      isLiveAuto: clusterBadge !== null,
      isPinned: Boolean(saved?.pinned),
      isSaved: Boolean(saved),
      regionTag: saved?.regionTag,
      pack,
      savedGame: saved,
    });
  }

  for (const saved of savedGames) {
    if (byId.has(saved.id)) continue;
    const cleanClientId = repairDiscordAppId(saved.clientId);
    if (saved.source === 'catalog' && cleanClientId && packByClientId.has(cleanClientId)) continue;
    const cat = cleanClientId ? catalogByClientId.get(cleanClientId) : undefined;
    const aliases = [...(saved.catalogHints ?? []), ...(cat?.aliases ?? [])];
    byId.set(saved.id, {
      id: saved.id,
      title: saved.customNameOverride || saved.name,
      clientId: cleanClientId,
      iconUrl: sanitizeHttpsUrl(
        resolveGameIconUrl(saved.id, cleanClientId, saved.iconUrl ?? cat?.iconUrl)
      ),
      aliases,
      aliasesJoined: aliases.join(' '),
      genreArchetype: saved.tags[0] ?? 'Library',
      clusterBadge: null,
      packTier: saved.source === 'custom' ? 'user' : 'archetype',
      isCurated: false,
      isLiveAuto: false,
      isPinned: saved.pinned,
      isSaved: true,
      regionTag: saved.regionTag,
      savedGame: saved,
    });
  }

  for (const cat of catalogGames) {
    const cleanCatId = repairDiscordAppId(cat.id);
    const existingByApp = savedByClientId.get(cleanCatId);
    if (existingByApp && byId.has(existingByApp.id)) continue;
    const existingPack = packByClientId.get(cleanCatId);
    if (existingPack && byId.has(existingPack.gameId)) continue;
    const id = `cat:${cleanCatId}`;
    if (byId.has(id)) continue;
    byId.set(id, {
      id,
      title: cat.name,
      clientId: cleanCatId,
      iconUrl: sanitizeHttpsUrl(resolveGameIconUrl(null, cleanCatId, cat.iconUrl)),
      aliases: cat.aliases,
      aliasesJoined: cat.aliases.join(' '),
      genreArchetype: 'Discord Catalog',
      clusterBadge: null,
      packTier: 'catalog',
      isCurated: false,
      isLiveAuto: false,
      isPinned: false,
      isSaved: false,
    });
  }

  return Array.from(byId.values()).sort((a, b) => {
    const rank = (x: GameCatalogItem): number => {
      if (x.id === activeGameId) return 0;
      if (x.isPinned) return 1;
      if (x.packTier === 'user') return 2;
      if (x.isCurated) return 3;
      if (x.isSaved) return 4;
      return 5;
    };
    const diff = rank(a) - rank(b);
    return diff !== 0 ? diff : a.title.localeCompare(b.title);
  });
}

export function useLibraryCatalog(filterMode: LibraryFilterMode, query: string) {
  const savedGames = usePresenceStore((s) => s.games);
  const packs = usePresenceStore((s) => s.packs);
  const packsVersion = usePresenceStore((s) => s.packsVersion);
  const activeGameId = usePresenceStore((s) => s.activePresence.gameId);
  const selectedGameId = useShellStore((s) => s.selectedGameId);

  const [catalogGames, setCatalogGames] = useState<CatalogGame[]>([]);

  useEffect(() => {
    let active = true;
    const api = window.presenceApi;
    if (!api) return;

    const loadCatalog = () => {
      void api.listAllCatalog().then((all) => {
        if (active && all.length > 0) setCatalogGames(all);
      });
    };

    loadCatalog();
    // Retry once after background catalog init finishes if initial cache was empty
    const timer = window.setTimeout(loadCatalog, 2500);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [packsVersion, savedGames.length]);

  const allItems = useMemo(
    () => buildMergedCatalog(savedGames, packs, catalogGames, activeGameId),
    [savedGames, packs, catalogGames, activeGameId]
  );

  useEffect(() => {
    queueMicrotask(() => {
      rebuildSearchSnapshots(allItems, packs);
    });
  }, [allItems, packs, packsVersion]);

  const filteredItems = useMemo(
    () =>
      filterGamesWithIndex(allItems, query, filterMode, {
        activeGameId,
        selectedGameId,
      }),
    [allItems, query, filterMode, activeGameId, selectedGameId]
  );

  return {
    allItems,
    filteredItems,
    totalCount: allItems.length,
    filteredCount: filteredItems.length,
  };
}
