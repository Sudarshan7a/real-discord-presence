import type { GameActivityPack } from '../../../shared/pack-schema';
import type { CatalogGame, SavedGame } from '../../../shared/types';
import { repairDiscordAppId } from '../../../shared/bundled-icons';
import { savedGameToActivityPack } from '../../../shared/pack-fallback';

export interface ActivePackResolution {
  pack: GameActivityPack | null;
  savedGame: SavedGame | null;
}

/**
 * Resolves the active GameActivityPack for Stage Composer, Preview, Flow & Mini
 * without silently falling back to `packs[0]` when a user selects a SavedGame,
 * Discord Catalog game, or custom game.
 */
export function resolveActivePack(opts: {
  selectedGameId: string | null;
  activeGameId: string | null;
  packs: readonly GameActivityPack[];
  games: readonly SavedGame[];
  catalogResults?: readonly CatalogGame[];
}): ActivePackResolution {
  const { selectedGameId, activeGameId, packs, games, catalogResults } = opts;
  const explicitTargetId = selectedGameId ?? activeGameId;

  if (!explicitTargetId) {
    const firstPack = packs[0] ?? null;
    if (firstPack) {
      const saved =
        games.find(
          (g) =>
            g.id === firstPack.gameId ||
            repairDiscordAppId(g.clientId) === repairDiscordAppId(firstPack.discordAppId)
        ) ?? null;
      return { pack: firstPack, savedGame: saved };
    }
    const firstGame = games[0] ?? null;
    if (firstGame) {
      return { pack: savedGameToActivityPack(firstGame), savedGame: firstGame };
    }
    return { pack: null, savedGame: null };
  }

  // 1. Direct curated pack/dossier ID match
  const exactPack = packs.find((p) => p.gameId === explicitTargetId);
  if (exactPack) {
    const saved =
      games.find(
        (g) =>
          g.id === exactPack.gameId ||
          (exactPack.discordAppId &&
            repairDiscordAppId(g.clientId) === repairDiscordAppId(exactPack.discordAppId))
      ) ?? null;
    return { pack: exactPack, savedGame: saved };
  }

  // 2. Match SavedGame (including 25k Discord Catalog games added to library or custom entries)
  const savedMatch =
    games.find((g) => g.id === explicitTargetId) ??
    games.find((g) => repairDiscordAppId(g.clientId) === repairDiscordAppId(explicitTargetId)) ??
    null;
  if (savedMatch) {
    const cleanClientId = repairDiscordAppId(savedMatch.clientId);
    const matchingCurated = cleanClientId
      ? packs.find((p) => repairDiscordAppId(p.discordAppId) === cleanClientId) ?? null
      : null;
    if (matchingCurated && savedMatch.source === 'catalog') {
      return { pack: matchingCurated, savedGame: savedMatch };
    }
    const catMatch = catalogResults?.find((c) => c.id === cleanClientId) ?? null;
    return {
      pack: savedGameToActivityPack(savedMatch, catMatch),
      savedGame: savedMatch,
    };
  }

  // 3. Match Discord Catalog entry by appId directly (e.g. Command Palette / Search before saving)
  const repairedTarget = repairDiscordAppId(explicitTargetId);
  const packByAppId = packs.find((p) => repairDiscordAppId(p.discordAppId) === repairedTarget);
  if (packByAppId) {
    return { pack: packByAppId, savedGame: null };
  }
  const catMatch = catalogResults?.find((c) => c.id === repairedTarget) ?? null;
  if (catMatch) {
    const tempSaved: SavedGame = {
      id: catMatch.id,
      clientId: catMatch.id,
      name: catMatch.name,
      defaultActivityType: 0,
      defaultStatusDisplayType: 0,
      iconUrl: catMatch.iconUrl,
      source: 'catalog',
      tags: [],
      enabled: true,
      pinned: false,
      catalogHints: [catMatch.name, ...catMatch.aliases],
      presets: [{ id: 'default', label: 'Playing', details: `Playing ${catMatch.name}`, state: 'In Lobby' }],
    };
    return { pack: savedGameToActivityPack(tempSaved, catMatch), savedGame: null };
  }

  // 4. Only if nothing matched, fall back safely
  const fallbackPack = packs[0] ?? null;
  return { pack: fallbackPack, savedGame: null };
}
