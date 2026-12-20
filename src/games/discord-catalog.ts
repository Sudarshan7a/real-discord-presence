import fs from 'node:fs';
import path from 'node:path';
import type { DetectableExecutable } from '../shared/stub-schema';
import type { CatalogGame, CatalogStatus } from '../shared/types';
import { resolveGameIconUrl } from './bundled-icons';
import { resolveCatalogIconWithFallback } from './icon-fallback';
import { expandCatalogQuery, normalizeCatalogQuery } from './regional-aliases';

interface RawDetectableApp {
  id?: string;
  name?: string;
  aliases?: string[];
  icon?: string | null;
  executables?: DetectableExecutable[];
  third_party_skus?: Array<{ distributor: string; id?: string }>;
}

interface IndexedCatalogGame {
  game: CatalogGame;
  nameLower: string;
  nameNormalized: string;
  aliasesLower: string[];
}

const DETECTABLE_URL = 'https://discord.com/api/v10/applications/detectable';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const OFFLINE_SEED_GAMES: CatalogGame[] = [
  {
    id: '1247227126416146462',
    name: 'Wuthering Waves',
    aliases: ['WuWa', 'Mingchao'],
    iconUrl: resolveGameIconUrl('wuthering-waves', '1247227126416146462'),
  },
  {
    id: '1257819671114289184',
    name: 'Zenless Zone Zero',
    aliases: ['ZZZ'],
    iconUrl: resolveGameIconUrl('zenless-zone-zero', '1257819671114289184'),
  },
  {
    id: '762434991303950386',
    name: 'Genshin Impact',
    aliases: ['Genshin'],
    iconUrl: resolveGameIconUrl('genshin-impact', '762434991303950386'),
  },
  {
    id: '1402418703554842694',
    name: 'Fortnite',
    aliases: [],
    iconUrl: resolveGameIconUrl('fortnite', '1402418703554842694'),
  },
];

export class DiscordGameCatalog {
  private readonly cachePath: string;
  private games: CatalogGame[] = [];
  private indexed: IndexedCatalogGame[] = [];
  private exactNameMap = new Map<string, CatalogGame[]>();
  private normalizedNameMap = new Map<string, CatalogGame[]>();
  private exactAliasMap = new Map<string, CatalogGame[]>();
  private updatedAt: number | null = null;
  private loading = false;
  private lastError?: string;
  private cacheDirty = false;
  private cacheFlushTimer: NodeJS.Timeout | null = null;

  constructor(userDataDir: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.cachePath = path.join(userDataDir, 'catalog-cache.json');
  }

  private setGames(games: CatalogGame[]): void {
    const enriched = games.map((game) => ({
      ...game,
      iconUrl: resolveGameIconUrl(null, game.id, game.iconUrl),
    }));
    this.games = enriched;
    this.exactNameMap.clear();
    this.normalizedNameMap.clear();
    this.exactAliasMap.clear();
    const pushTo = (map: Map<string, CatalogGame[]>, key: string, game: CatalogGame) => {
      if (!key) return;
      const list = map.get(key);
      if (list) list.push(game);
      else map.set(key, [game]);
    };
    this.indexed = enriched.map((game) => {
      const nameLower = game.name.toLowerCase();
      const nameNormalized = normalizeCatalogQuery(game.name);
      const aliasesLower = game.aliases.map((a) => a.toLowerCase());
      pushTo(this.exactNameMap, nameLower, game);
      pushTo(this.normalizedNameMap, nameNormalized, game);
      for (const a of aliasesLower) pushTo(this.exactAliasMap, a, game);
      return { game, nameLower, nameNormalized, aliasesLower };
    });
  }

  public setGamesForTesting(games: CatalogGame[]): void {
    this.setGames([...games]);
    this.updatedAt = Date.now();
  }

  public getStatus(): CatalogStatus {
    return {
      totalGames: this.games.length,
      updatedAt: this.updatedAt,
      loading: this.loading,
      lastError: this.lastError,
    };
  }

  public listAll(): CatalogGame[] {
    return this.games;
  }

  public async init(): Promise<void> {
    const cached = this.readCache();
    if (cached && cached.games.length > 0) {
      this.setGames(cached.games);
      this.updatedAt = cached.updatedAt;
      if (Date.now() - cached.updatedAt > CACHE_TTL_MS) {
        this.refresh().catch(() => {});
      }
      return;
    }

    try {
      await this.refresh();
    } catch {
      if (this.games.length === 0) {
        this.setGames([...OFFLINE_SEED_GAMES]);
      }
    }
  }

  public async refresh(): Promise<CatalogStatus> {
    if (this.loading) return this.getStatus();
    this.loading = true;
    this.lastError = undefined;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 18_000);

    try {
      const res = await fetch(DETECTABLE_URL, {
        signal: controller.signal,
        headers: { 'User-Agent': 'GamePresenceLauncher/2.0' },
      });

      if (!res.ok) {
        throw new Error(`Discord catalog returned HTTP ${res.status}`);
      }

      const raw = (await res.json()) as RawDetectableApp[];
      const compact: CatalogGame[] = [];

      for (const app of raw) {
        if (!app?.id || !app?.name) continue;
        const executables = Array.isArray(app.executables)
          ? app.executables
              .filter((e) => e && typeof e.name === 'string' && typeof e.os === 'string')
              .map((e) => ({
                name: e.name,
                os: e.os,
                is_launcher: Boolean(e.is_launcher),
                ...(e.arguments !== undefined ? { arguments: e.arguments } : {}),
              }))
          : undefined;
        const rawIconUrl = app.icon
          ? `https://cdn.discordapp.com/app-icons/${app.id}/${app.icon}.png?size=256`
          : null;
        compact.push({
          id: app.id,
          name: app.name,
          aliases: Array.isArray(app.aliases) ? app.aliases : [],
          iconUrl: resolveGameIconUrl(null, app.id, rawIconUrl),
          ...(executables && executables.length > 0 ? { executables } : {}),
          ...(Array.isArray(app.third_party_skus) && app.third_party_skus.length > 0
            ? { third_party_skus: app.third_party_skus }
            : {}),
        });
      }

      this.setGames(compact);
      this.updatedAt = Date.now();
      this.writeCacheAtomic({ updatedAt: this.updatedAt, games: compact });
      return this.getStatus();
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'Failed to load Discord catalog';
      throw err;
    } finally {
      clearTimeout(timeout);
      this.loading = false;
    }
  }

  public search(query: string, limit = 30): CatalogGame[] {
    const trimmed = query.trim();
    if (!trimmed) return this.games.slice(0, limit);

    const { rawLower, normalized, aliasTargetsLower } = expandCatalogQuery(trimmed);
    const results: CatalogGame[] = [];
    const seen = new Set<string>();

    const pushFromMap = (map: Map<string, CatalogGame[]>, key: string): boolean => {
      const matches = map.get(key);
      if (!matches) return false;
      for (const g of matches) {
        if (!seen.has(g.id)) {
          seen.add(g.id);
          results.push(g);
          if (results.length >= limit) return true;
        }
      }
      return false;
    };

    if (pushFromMap(this.exactNameMap, rawLower)) return results;
    if (normalized && pushFromMap(this.normalizedNameMap, normalized)) return results;
    for (const target of aliasTargetsLower) {
      if (pushFromMap(this.exactNameMap, target)) return results;
      if (pushFromMap(this.normalizedNameMap, normalizeCatalogQuery(target))) return results;
    }
    if (pushFromMap(this.exactAliasMap, rawLower)) return results;
    for (const target of aliasTargetsLower) {
      if (pushFromMap(this.exactAliasMap, target)) return results;
    }
    if (aliasTargetsLower.length > 0 && results.length > 0) {
      return results;
    }

    const prefix: CatalogGame[] = [];
    const includes: CatalogGame[] = [];
    const scanAliasTargets = results.length === 0 ? aliasTargetsLower : [];

    for (let i = 0; i < this.indexed.length; i++) {
      const entry = this.indexed[i]!;
      const { game, nameLower, aliasesLower } = entry;

      const pos = nameLower.indexOf(rawLower);
      if (pos === 0) {
        if (!seen.has(game.id)) {
          seen.add(game.id);
          prefix.push(game);
          if (results.length + prefix.length >= limit) break;
        }
        continue;
      }

      if (pos > 0) {
        if (includes.length < limit && !seen.has(game.id)) {
          seen.add(game.id);
          includes.push(game);
        }
        continue;
      }

      if (aliasesLower.length > 0) {
        let aliasMatched = false;
        for (let k = 0; k < aliasesLower.length; k++) {
          if (aliasesLower[k]!.includes(rawLower)) {
            aliasMatched = true;
            break;
          }
        }
        if (aliasMatched) {
          if (includes.length < limit && !seen.has(game.id)) {
            seen.add(game.id);
            includes.push(game);
          }
          continue;
        }
      }

      for (let j = 0; j < scanAliasTargets.length; j++) {
        const tPos = nameLower.indexOf(scanAliasTargets[j]!);
        if (tPos === 0) {
          if (!seen.has(game.id)) {
            seen.add(game.id);
            prefix.push(game);
          }
          break;
        }
        if (tPos > 0) {
          if (includes.length < limit && !seen.has(game.id)) {
            seen.add(game.id);
            includes.push(game);
          }
          break;
        }
      }
    }

    return [...results, ...prefix, ...includes].slice(0, limit);
  }

  public findBestMatch(names: string[]): CatalogGame | undefined {
    const pickBest = (matches: CatalogGame[] | undefined): CatalogGame | undefined => {
      if (!matches || matches.length === 0) return undefined;
      return matches.find((g) => (g.executables?.length ?? 0) > 0) ?? matches[0];
    };

    for (const target of names) {
      const q = target.trim().toLowerCase();
      if (!q) continue;
      const hit = pickBest(this.exactNameMap.get(q));
      if (hit) return hit;
    }

    for (const target of names) {
      const qNorm = normalizeCatalogQuery(target);
      if (!qNorm) continue;
      const hit = pickBest(this.normalizedNameMap.get(qNorm));
      if (hit) return hit;
    }

    for (const target of names) {
      const q = target.trim().toLowerCase();
      if (!q) continue;
      const hit = pickBest(this.exactAliasMap.get(q));
      if (hit) return hit;
    }

    for (const target of names) {
      const q = target.trim().toLowerCase();
      if (!q) continue;
      const starts = this.indexed.find((e) => e.nameLower.startsWith(q));
      if (starts) return starts.game;
    }

    return undefined;
  }

  public flushCacheNow(): void {
    if (this.cacheFlushTimer) {
      clearTimeout(this.cacheFlushTimer);
      this.cacheFlushTimer = null;
    }
    if (!this.cacheDirty) return;
    this.cacheDirty = false;
    try {
      this.writeCacheAtomic({ updatedAt: this.updatedAt || Date.now(), games: this.games });
    } catch {
      // Best-effort debounced persistence
    }
  }

  private scheduleCacheFlush(): void {
    this.cacheDirty = true;
    if (this.cacheFlushTimer) return;
    this.cacheFlushTimer = setTimeout(() => {
      this.cacheFlushTimer = null;
      this.flushCacheNow();
    }, 2_000);
    this.cacheFlushTimer.unref();
  }

  /**
   * Resolves a Discord application's icon URL with multi-tier fallback:
   * bundled icon -> Discord `/rpc` -> base-game sibling `/rpc` -> Steam CDN.
   */
  public async resolveAppIcon(appId: string): Promise<string | null> {
    const cleanId = appId.trim();
    if (!/^\d{15,22}$/.test(cleanId)) return null;

    const existing = this.games.find((g) => g.id === cleanId);
    const bundled = resolveGameIconUrl(null, cleanId, existing?.iconUrl);
    if (bundled) {
      if (existing && existing.iconUrl !== bundled) {
        existing.iconUrl = bundled;
        this.scheduleCacheFlush();
      }
      return bundled;
    }

    const url = await resolveCatalogIconWithFallback(cleanId, existing, (baseName) => {
      const lower = baseName.toLowerCase();
      const norm = normalizeCatalogQuery(baseName);
      const exact = this.exactNameMap.get(lower)?.find((g) => g.id !== cleanId);
      if (exact) return exact;
      return this.normalizedNameMap.get(norm)?.find((g) => g.id !== cleanId);
    });
    if (url && existing) {
      existing.iconUrl = url;
      this.scheduleCacheFlush();
    }
    return url;
  }

  private readCache(): { updatedAt: number; games: CatalogGame[] } | null {
    try {
      if (!fs.existsSync(this.cachePath)) return null;
      return JSON.parse(fs.readFileSync(this.cachePath, 'utf8'));
    } catch {
      return null;
    }
  }

  private writeCacheAtomic(payload: { updatedAt: number; games: CatalogGame[] }): void {
    const tmp = `${this.cachePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmp, this.cachePath);
  }
}
