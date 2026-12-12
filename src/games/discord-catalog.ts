import fs from 'node:fs';
import path from 'node:path';
import { CatalogGame, CatalogStatus } from '../shared/types';

interface RawDetectableApp {
  id?: string;
  name?: string;
  aliases?: string[];
  icon?: string | null;
}

const DETECTABLE_URL = 'https://discord.com/api/v10/applications/detectable';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export class DiscordGameCatalog {
  private readonly cachePath: string;
  private games: CatalogGame[] = [];
  private updatedAt: number | null = null;
  private loading = false;
  private lastError?: string;

  constructor(userDataDir: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.cachePath = path.join(userDataDir, 'catalog-cache.json');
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
      this.games = cached.games;
      this.updatedAt = cached.updatedAt;
      if (Date.now() - cached.updatedAt > CACHE_TTL_MS) {
        this.refresh().catch(() => {});
      }
      return;
    }

    try {
      await this.refresh();
    } catch {
      // Offline on first run: app still boots cleanly and supports Custom App IDs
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
        headers: { 'User-Agent': 'GamePresenceLauncher/1.0' },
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

      this.games = compact;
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
    const q = query.trim().toLowerCase();
    if (!q) return this.games.slice(0, limit);

    const exact: CatalogGame[] = [];
    const prefix: CatalogGame[] = [];
    const includes: CatalogGame[] = [];

    for (const g of this.games) {
      const nameLower = g.name.toLowerCase();
      const aliasExact = g.aliases.some((a) => a.toLowerCase() === q);
      const aliasMatch = aliasExact || g.aliases.some((a) => a.toLowerCase().includes(q));

      if (nameLower === q || aliasExact) exact.push(g);
      else if (nameLower.startsWith(q)) prefix.push(g);
      else if (nameLower.includes(q) || aliasMatch) includes.push(g);

      if (exact.length + prefix.length + includes.length >= limit * 4) break;
    }

    return [...exact, ...prefix, ...includes].slice(0, limit);
  }

  public findBestMatch(names: string[]): CatalogGame | undefined {
    for (const target of names) {
      const q = target.trim().toLowerCase();
      if (!q) continue;

      const exact = this.games.find(
        (g) => g.name.toLowerCase() === q || g.aliases.some((a) => a.toLowerCase() === q)
      );
      if (exact) return exact;
    }

    for (const target of names) {
      const q = target.trim().toLowerCase();
      if (!q) continue;
      const starts = this.games.find((g) => g.name.toLowerCase().startsWith(q));
      if (starts) return starts;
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
