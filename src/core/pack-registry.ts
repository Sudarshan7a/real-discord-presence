import fs from 'node:fs';
import path from 'node:path';
import type { StructuredLogger } from './logger';
import { GameActivityPack, GameActivityPackSchema } from '../shared/pack-schema';

export type PackTier = 'user' | 'curated' | 'archetype';

export interface ResolvedPack {
  pack: GameActivityPack;
  tier: PackTier;
}

export interface PackRegistryOptions {
  userPacksDir?: string;
  curatedPacksDir?: string;
  expansionPacksDir?: string;
  archetypesDir?: string;
  curatedPacks?: GameActivityPack[];
  archetypePacks?: GameActivityPack[];
  logger?: StructuredLogger;
  onWarning?: (message: string, meta?: Record<string, unknown>) => void;
}

function normalizeExe(exe: string): string {
  return path.basename(exe.trim()).toLowerCase();
}

export class PackRegistry {
  private readonly userPacksDir?: string;
  private readonly curatedPacksDir?: string;
  private readonly expansionPacksDir?: string;
  private readonly archetypesDir?: string;
  private readonly logger?: StructuredLogger;
  private readonly onWarning?: (message: string, meta?: Record<string, unknown>) => void;

  private readonly userById = new Map<string, GameActivityPack>();
  private readonly curatedById = new Map<string, GameActivityPack>();
  private readonly archetypeByKey = new Map<string, GameActivityPack>();
  private readonly exeIndex = new Map<string, ResolvedPack>();
  private readonly loadedBundles = new Set<string>();

  constructor(options: PackRegistryOptions = {}) {
    this.userPacksDir = options.userPacksDir;
    this.curatedPacksDir = options.curatedPacksDir;
    this.expansionPacksDir = options.expansionPacksDir;
    this.archetypesDir = options.archetypesDir;
    this.logger = options.logger;
    this.onWarning = options.onWarning;

    if (options.archetypePacks) {
      for (const pack of options.archetypePacks) this.registerArchetype(pack);
    }
    if (options.curatedPacks) {
      for (const pack of options.curatedPacks) this.registerCurated(pack);
    }
    this.reloadFromDisk();
  }

  public reloadFromDisk(): void {
    if (this.archetypesDir) {
      for (const pack of this.loadPacksFromDirectory(this.archetypesDir, 'archetype')) {
        this.registerArchetype(pack);
      }
    }
    if (this.curatedPacksDir) {
      for (const pack of this.loadPacksFromDirectory(this.curatedPacksDir, 'curated')) {
        this.registerCurated(pack);
      }
    }
    if (this.userPacksDir) {
      this.userById.clear();
      for (const pack of this.loadPacksFromDirectory(this.userPacksDir, 'user')) {
        this.userById.set(pack.gameId, pack);
      }
    }
    this.rebuildExecutableIndex();
  }

  public loadCategoryBundle(categoryId: string): GameActivityPack[] {
    if (this.loadedBundles.has(categoryId) || !this.expansionPacksDir) {
      return [];
    }
    const cleanId = categoryId.replace(/[^a-z0-9-]/gi, '');
    const bundlePath = path.join(this.expansionPacksDir, `${cleanId}.bundle.json`);
    if (!fs.existsSync(bundlePath)) return [];

    try {
      const raw: unknown = JSON.parse(fs.readFileSync(bundlePath, 'utf8'));
      const items = Array.isArray(raw) ? raw : [raw];
      const loaded: GameActivityPack[] = [];
      for (const item of items) {
        const pack = GameActivityPackSchema.parse(item);
        this.curatedById.set(pack.gameId, pack);
        loaded.push(pack);
      }
      this.loadedBundles.add(categoryId);
      this.rebuildExecutableIndex();
      return loaded;
    } catch (err) {
      const msg = `Failed to load category bundle "${cleanId}"`;
      const meta = { bundlePath, error: err instanceof Error ? err.message : String(err) };
      this.logger?.warn('pack-registry', msg, meta);
      this.onWarning?.(msg, meta);
      return [];
    }
  }

  public registerCurated(pack: GameActivityPack): void {
    const valid = GameActivityPackSchema.parse(pack);
    this.curatedById.set(valid.gameId, valid);
    this.rebuildExecutableIndex();
  }

  public registerArchetype(pack: GameActivityPack): void {
    const valid = GameActivityPackSchema.parse(pack);
    this.archetypeByKey.set(valid.gameId.toLowerCase(), valid);
    if (valid.genre) {
      this.archetypeByKey.set(valid.genre.trim().toLowerCase(), valid);
    }
  }

  public resolveByGameId(gameId: string): ResolvedPack | null {
    const userPack = this.userById.get(gameId);
    if (userPack) return { pack: userPack, tier: 'user' };

    const curatedPack = this.curatedById.get(gameId);
    if (curatedPack) return { pack: curatedPack, tier: 'curated' };

    const archetype = this.archetypeByKey.get(gameId.toLowerCase());
    if (archetype) return { pack: archetype, tier: 'archetype' };

    return null;
  }

  public resolveByExecutable(executableName: string): ResolvedPack | null {
    return this.exeIndex.get(normalizeExe(executableName)) ?? null;
  }

  public resolveWithFallback(query: {
    gameId?: string;
    executable?: string;
    genre?: string;
  }): ResolvedPack | null {
    if (query.gameId) {
      const byId = this.resolveByGameId(query.gameId);
      if (byId) return byId;
    }
    if (query.executable) {
      const byExe = this.resolveByExecutable(query.executable);
      if (byExe) return byExe;
    }
    if (query.genre) {
      const arch = this.archetypeByKey.get(query.genre.trim().toLowerCase());
      if (arch) return { pack: arch, tier: 'archetype' };
    }
    return null;
  }

  public listAllPacks(): ResolvedPack[] {
    const merged = new Map<string, ResolvedPack>();
    for (const [id, pack] of this.curatedById) {
      merged.set(id, { pack, tier: 'curated' });
    }
    for (const [id, pack] of this.userById) {
      merged.set(id, { pack, tier: 'user' });
    }
    return [...merged.values()];
  }

  public listArchetypes(): GameActivityPack[] {
    return [...new Set(this.archetypeByKey.values())];
  }

  private rebuildExecutableIndex(): void {
    this.exeIndex.clear();
    // Register curated first, then overwrite with user overrides for strict precedence
    for (const pack of this.curatedById.values()) {
      for (const exe of pack.executables) {
        this.exeIndex.set(normalizeExe(exe), { pack, tier: 'curated' });
      }
    }
    for (const pack of this.userById.values()) {
      for (const exe of pack.executables) {
        this.exeIndex.set(normalizeExe(exe), { pack, tier: 'user' });
      }
    }
  }

  private loadPacksFromDirectory(dirPath: string, tier: PackTier): GameActivityPack[] {
    if (!fs.existsSync(dirPath)) return [];
    const loaded: GameActivityPack[] = [];

    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        loaded.push(...this.loadPacksFromDirectory(fullPath, tier));
        continue;
      }
      if (!entry.name.endsWith('.json')) continue;

      try {
        const raw: unknown = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
        const items = Array.isArray(raw) ? raw : [raw];
        for (const item of items) {
          loaded.push(GameActivityPackSchema.parse(item));
        }
      } catch (err) {
        const msg = `Invalid ${tier} pack JSON in ${entry.name}`;
        const meta = {
          filePath: fullPath,
          error: err instanceof Error ? err.message : String(err),
        };
        this.logger?.warn('pack-registry', msg, meta);
        this.onWarning?.(msg, meta);
      }
    }

    return loaded;
  }
}
