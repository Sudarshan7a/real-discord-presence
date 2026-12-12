import type { PortalAsset } from '../shared/types';

interface RawPortalAsset {
  id?: string;
  name?: string;
  type?: number;
}

export interface AssetListResult {
  assets: PortalAsset[];
  error?: string;
  fromCache: boolean;
}

interface CacheEntry {
  fetchedAt: number;
  assets: PortalAsset[];
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 5000;
const APP_ID_RE = /^\d{17,20}$/;

export class AssetInspector {
  private readonly cache = new Map<string, CacheEntry>();

  constructor(private readonly fetchFn: typeof fetch = fetch) {}

  public clearCache(appId?: string): void {
    if (appId) this.cache.delete(appId);
    else this.cache.clear();
  }

  public async listForApp(appId: string, forceRefresh = false): Promise<AssetListResult> {
    const cleanId = appId.trim();
    if (!APP_ID_RE.test(cleanId)) {
      return {
        assets: [],
        error: 'Application ID must be 17–20 digits to inspect Developer Portal assets.',
        fromCache: false,
      };
    }

    if (!forceRefresh) {
      const cached = this.cache.get(cleanId);
      if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
        return { assets: [...cached.assets], fromCache: true };
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const url = `https://discord.com/api/v10/oauth2/applications/${cleanId}/assets`;
      const res = await this.fetchFn(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'GamePresenceLauncher/2.0' },
      });

      if (res.status === 404) {
        return {
          assets: [],
          error: 'No public Rich Presence assets found for this Application ID (404).',
          fromCache: false,
        };
      }
      if (res.status === 429) {
        return {
          assets: [],
          error: 'Discord API rate limit reached (429). Please wait a moment before retrying.',
          fromCache: false,
        };
      }
      if (!res.ok) {
        return {
          assets: [],
          error: `Discord returned HTTP ${res.status} while fetching assets.`,
          fromCache: false,
        };
      }

      const raw = (await res.json()) as unknown;
      if (!Array.isArray(raw)) {
        return { assets: [], error: 'Unexpected response format from Discord assets API.', fromCache: false };
      }

      const assets: PortalAsset[] = [];
      for (const entry of raw as RawPortalAsset[]) {
        if (!entry || typeof entry.id !== 'string' || typeof entry.name !== 'string') continue;
        assets.push({
          id: entry.id,
          name: entry.name,
          type: typeof entry.type === 'number' ? entry.type : 1,
          previewUrl: `https://cdn.discordapp.com/app-assets/${cleanId}/${entry.id}.png`,
        });
      }

      this.cache.set(cleanId, { fetchedAt: Date.now(), assets });
      return { assets: [...assets], fromCache: false };
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? 'Timed out while contacting Discord assets API.'
          : err instanceof Error
            ? err.message
            : 'Network error while fetching Discord assets.';
      return { assets: [], error: message, fromCache: false };
    } finally {
      clearTimeout(timer);
    }
  }
}
