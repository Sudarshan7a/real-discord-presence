import fs from 'node:fs';
import path from 'node:path';
import type { CatalogGame, CatalogStatus } from '../shared/types';
import { expandCatalogQuery } from './regional-aliases';

interface RawDetectableApp {
  id?: string;
  name?: string;
  aliases?: string[];
  icon?: string | null;
}

interface IndexedCatalogGame {
  game: CatalogGame;
  nameLower: string;
  aliasesLower: string[];
}

const DETECTABLE_URL = 'https://discord.com/api/v10/applications/detectable';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const OFFLINE_SEED_GAMES: CatalogGame[] = [
  { id: '1247227126416146462', name: 'Wuthering Waves', aliases: ['WuWa', 'Mingchao'], iconUrl: null },
  { id: '1124350226706767922', name: 'Zenless Zone Zero', aliases: ['ZZZ'], iconUrl: null },
  { id: '762434991303950386', name: 'Genshin Impact', aliases: ['Genshin'], iconUrl: null },
  { id: '432980957394370572', name: 'Fortnite', aliases: [], iconUrl: null },
];

export class DiscordGameCatalog {
  private readonly cachePath: string;
  private games: CatalogGame[] = [];
  private indexed: IndexedCatalogGame[] = [];
  private exactMap = new Map<string, CatalogGame[]>();
  private updatedAt: number | null = null;
  private loading = false;
  private lastError?: string;

  constructor(userDataDir: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.cachePath = path.join(userDataDir, 'catalog-cache.json');
  }

  private setGames(games: CatalogGame[]): void {
    this.games = games;
    this.exactMap.clear();
    this.indexed = games.map((game) => {
      const nameLower = game.name.toLowerCase();
      const aliasesLower = game.aliases.map((a) => a.toLowerCase());
      const addExact = (key: string) => {
        const list = this.exactMap.get(key);
        if (list) list.push(game);
        else this.exactMap.set(key, [game]);
      };
      addExact(nameLower);
      for (const a of aliasesLower) addExact(a);
      return { game, nameLower, aliasesLower };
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
        compact.push({
          id: app.id,
          name: app.name,
          aliases: Array.isArray(app.aliases) ? app.aliases : [],
          iconUrl: app.icon
            ? `https://cdn.discordapp.com/app-icons/${app.id}/${app.icon}.png?size=256`
            : null,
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

    const { rawLower, aliasTargetsLower } = expandCatalogQuery(trimmed);
    const results: CatalogGame[] = [];
    const seen = new Set<string>();

    const pushUnique = (game: CatalogGame) => {
      if (!seen.has(game.id)) {
        seen.add(game.id);
        results.push(game);
      }
    };

    const exactMatches = this.exactMap.get(rawLower);
    if (exactMatches) {
      for (const g of exactMatches) {
        pushUnique(g);
        if (results.length >= limit) return results;
      }
    }

    for (let j = 0; j < aliasTargetsLower.length; j++) {
      const aliasMatches = this.exactMap.get(aliasTargetsLower[j]!);
      if (aliasMatches) {
        for (const g of aliasMatches) {
          pushUnique(g);
          if (results.length >= limit) return results;
        }
      }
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
    for (const target of names) {
      const q = target.trim().toLowerCase();
      if (!q) continue;

      const exact = this.indexed.find(
        (e) => e.nameLower === q || e.aliasesLower.includes(q)
      );
      if (exact) return exact.game;
    }

    for (const target of names) {
      const q = target.trim().toLowerCase();
      if (!q) continue;
      const starts = this.indexed.find((e) => e.nameLower.startsWith(q));
      if (starts) return starts.game;
    }

    return undefined;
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
