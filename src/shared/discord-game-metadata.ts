import metadataJson from './discord-game-metadata.json';
import { repairDiscordAppId } from './bundled-icons';

export interface DiscordExecutableSpec {
  readonly name: string;
  readonly os: 'win32';
  readonly is_launcher: boolean;
  readonly arguments?: string;
}

export interface DiscordGameMetadataEntry {
  readonly appId: string;
  readonly gameIds: readonly string[];
  readonly discordName: string;
  readonly rpcName: string;
  readonly steamAppId: string | null;
  readonly executables: readonly DiscordExecutableSpec[];
}

const ENTRIES = metadataJson as readonly DiscordGameMetadataEntry[];

export const DISCORD_METADATA_BY_APP_ID: ReadonlyMap<string, DiscordGameMetadataEntry> = new Map(
  ENTRIES.map((entry) => [entry.appId, entry])
);

export const DISCORD_METADATA_BY_GAME_ID: ReadonlyMap<string, DiscordGameMetadataEntry> = new Map(
  ENTRIES.flatMap((entry) => entry.gameIds.map((gameId) => [gameId.toLowerCase(), entry] as const))
);

/**
 * Resolves verified live Discord registry metadata (canonical name, Steam SKU,
 * and Win32 executable paths/args) by curated gameId or Discord Application ID.
 */
export function getDiscordMetadata(
  gameId?: string | null,
  appId?: string | null
): DiscordGameMetadataEntry | null {
  const repairedAppId = repairDiscordAppId(appId);
  if (repairedAppId) {
    const byApp = DISCORD_METADATA_BY_APP_ID.get(repairedAppId);
    if (byApp) return byApp;
  }
  const cleanGameId = gameId?.trim().toLowerCase();
  if (cleanGameId) {
    const byGame = DISCORD_METADATA_BY_GAME_ID.get(cleanGameId);
    if (byGame) return byGame;
  }
  return null;
}

/**
 * Normalizes a Win32 executable spec name to its lowercase basename for process
 * matching while preserving full relative paths in `DiscordExecutableSpec.name`.
 */
export function getExecutableBasename(rawPath: string): string {
  const clean = rawPath.trim().replace(/^>+/, '').replace(/\\/g, '/');
  const slash = clean.lastIndexOf('/');
  return slash >= 0 ? clean.slice(slash + 1) : clean;
}
