import type { CatalogGame } from '../shared/types';
import { normalizeCatalogQuery } from './regional-aliases';

const RPC_APP_BASE_URL = 'https://discord.com/api/v10/applications';
const STEAM_SEARCH_URL = 'https://store.steampowered.com/api/storesearch/';
const STRICT_HTTPS_RE = /^https:\/\/[^\s<>"']+$/i;

const EDITION_SUFFIX_RE =
  /(?:\s*[:\-–—]\s*|\s+)(?:(?:digital\s+)?(?:complete|deluxe|definitive|ultimate|gold|enhanced|remastered|anniversary|collector'?s|special|standard|expanded|extended|game of the year|goty|director'?s cut|vr|hd)(?:\s+edition)?|edition|demo|playtest|beta|alpha|prologue|trial)$/i;

/**
 * Strips common edition/demo/remaster suffixes from a game title so an iconless
 * edition entry (e.g. "Game: Complete Edition") can inherit its base game's icon.
 */
export function stripEditionSuffix(name: string): string | null {
  const original = name.trim();
  if (!original) return null;
  let current = original;
  for (let i = 0; i < 2; i++) {
    const next = current.replace(EDITION_SUFFIX_RE, '').trim();
    if (!next || next === current) break;
    current = next;
  }
  if (current === original || current.length < 3) return null;
  return current;
}

export async function fetchDiscordRpcIcon(appId: string, timeoutMs = 6000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${RPC_APP_BASE_URL}/${appId}/rpc`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { icon?: string | null };
    if (!body.icon) return null;
    return `https://cdn.discordapp.com/app-icons/${appId}/${body.icon}.png?size=256`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function extractSteamAppId(game?: CatalogGame): string | null {
  const sku = game?.third_party_skus?.find(
    (s) => s.distributor === 'steam' && typeof s.id === 'string' && /^\d{2,10}$/.test(s.id.trim())
  );
  return sku?.id?.trim() ?? null;
}

export function steamHeaderUrl(steamAppId: string): string {
  return `https://cdn.akamai.steamstatic.com/steam/apps/${steamAppId}/header.jpg`;
}

async function isReachableImage(url: string, timeoutMs = 4500): Promise<boolean> {
  if (!STRICT_HTTPS_RE.test(url)) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'HEAD', signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function titlesMatchClosely(candidateName: string, queryName: string): boolean {
  const a = normalizeCatalogQuery(candidateName);
  const b = normalizeCatalogQuery(queryName);
  if (!a || !b) return false;
  if (a === b) return true;
  const aBase = normalizeCatalogQuery(stripEditionSuffix(candidateName) ?? candidateName);
  const bBase = normalizeCatalogQuery(stripEditionSuffix(queryName) ?? queryName);
  return Boolean(aBase && bBase && aBase === bBase);
}

export async function fetchSteamStoreIconUrl(
  gameName: string,
  timeoutMs = 5000
): Promise<string | null> {
  const term = gameName.trim();
  if (term.length < 3) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `${STEAM_SEARCH_URL}?term=${encodeURIComponent(term)}&l=english&cc=US`;
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      items?: Array<{ id?: number; name?: string; tiny_image?: string }>;
    };
    const match = data.items?.find((item) => item?.name && titlesMatchClosely(item.name, term));
    if (!match) return null;
    if (typeof match.id === 'number' && match.id > 0) {
      return steamHeaderUrl(String(match.id));
    }
    if (match.tiny_image && STRICT_HTTPS_RE.test(match.tiny_image)) {
      return match.tiny_image;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Multi-tier lazy icon resolution for catalog games missing from the bundled table:
 * 1. Discord `/applications/{id}/rpc` icon
 * 2. Base-game sibling `/rpc` icon (for edition/demo entries with icon: null)
 * 3. Steam CDN header via `third_party_skus` (verified reachable)
 * 4. Steam Store Search exact/normalized title match
 */
export async function resolveCatalogIconWithFallback(
  appId: string,
  game: CatalogGame | undefined,
  findSiblingByName: (baseName: string) => CatalogGame | undefined
): Promise<string | null> {
  const directRpc = await fetchDiscordRpcIcon(appId);
  if (directRpc) return directRpc;

  if (game?.name) {
    const baseName = stripEditionSuffix(game.name);
    if (baseName) {
      const sibling = findSiblingByName(baseName);
      if (sibling && sibling.id !== appId) {
        if (sibling.iconUrl && STRICT_HTTPS_RE.test(sibling.iconUrl)) {
          return sibling.iconUrl;
        }
        const siblingRpc = await fetchDiscordRpcIcon(sibling.id);
        if (siblingRpc) return siblingRpc;
      }
    }
  }

  const steamId = extractSteamAppId(game);
  if (steamId) {
    const candidate = steamHeaderUrl(steamId);
    if (await isReachableImage(candidate)) return candidate;
  }

  if (game?.name) {
    const searched = await fetchSteamStoreIconUrl(game.name);
    if (searched) return searched;
    const baseName = stripEditionSuffix(game.name);
    if (baseName) {
      return fetchSteamStoreIconUrl(baseName);
    }
  }

  return null;
}
