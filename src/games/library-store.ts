import fs from 'node:fs';
import path from 'node:path';
import type {
  ActivityPreset,
  ActivityType,
  AppSettings,
  CatalogGame,
  GamePackFile,
  SavedGame,
  StatusDisplayType,
} from '../shared/types';
import { ActivityPresetSchema, AppSettingsSchema, SavedGameSchema } from './schema';
import { STARTER_GAMES } from './defaults';
import { DiscordGameCatalog } from './discord-catalog';
import type { StructuredLogger } from '../core/logger';
import {
  atomicWriteJson,
  createLibraryEnvelope,
  readAndMigrateLibrary,
  readJsonWithRecovery,
} from '../storage/migrations';

export class LibraryStore {
  private readonly libraryPath: string;
  private readonly settingsPath: string;
  private games: SavedGame[] = [];
  private settings: AppSettings = AppSettingsSchema.parse({});

  constructor(userDataDir: string, private readonly logger?: StructuredLogger) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.libraryPath = path.join(userDataDir, 'library.json');
    this.settingsPath = path.join(userDataDir, 'settings.json');
    this.load();
  }

  private load(): void {
    const loadedGames = readAndMigrateLibrary(this.libraryPath, SavedGameSchema, this.logger);
    if (loadedGames && loadedGames.length > 0) {
      this.games = loadedGames;
    } else {
      this.games = structuredClone(STARTER_GAMES);
      this.saveGames(false);
    }

    const loadedSettings = readJsonWithRecovery(this.settingsPath, AppSettingsSchema);
    if (loadedSettings) {
      this.settings = loadedSettings;
    } else {
      this.saveSettings();
    }
  }

  private saveGames(backupExisting = true): void {
    atomicWriteJson(this.libraryPath, createLibraryEnvelope(this.games), { backupExisting });
  }

  private saveSettings(): void {
    atomicWriteJson(this.settingsPath, this.settings);
  }

  public getGames(includeHidden = true): SavedGame[] {
    const list = includeHidden ? [...this.games] : this.games.filter((g) => g.enabled);
    return list.sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }

  public getById(id: string): SavedGame | undefined {
    return this.games.find((g) => g.id === id);
  }

  public getSettings(): AppSettings {
    return { ...this.settings };
  }

  public updateSettings(patch: Partial<AppSettings>): AppSettings {
    this.settings = AppSettingsSchema.parse({ ...this.settings, ...patch });
    this.saveSettings();
    return this.getSettings();
  }

  /** Resolves missing official App IDs and official icons for starter games using the Discord catalog */
  public resolveFromCatalog(catalog: DiscordGameCatalog): number {
    let resolvedCount = 0;
    for (let i = 0; i < this.games.length; i++) {
      const g = this.games[i]!;
      if (g.source !== 'catalog') continue;
      if (g.clientId && g.iconUrl) continue;

      const hints = g.catalogHints?.length ? g.catalogHints : [g.name];
      const match = catalog.findBestMatch(hints);
      if (match) {
        this.games[i] = {
          ...g,
          clientId: g.clientId || match.id,
          iconUrl: g.iconUrl || match.iconUrl,
        };
        resolvedCount++;
      }
    }

    if (resolvedCount > 0) {
      this.saveGames();
    }
    return resolvedCount;
  }

  public addFromCatalog(game: CatalogGame): SavedGame {
    const existing = this.games.find((g) => g.clientId === game.id);
    if (existing) {
      if (!existing.enabled) {
        return this.updateGame(existing.id, { enabled: true });
      }
      return existing;
    }

    return this.addCustomGame({
      name: game.name,
      clientId: game.id,
      iconUrl: game.iconUrl,
      source: 'catalog',
      details: 'In Lobby',
      state: 'Ready to Play',
    });
  }

  public addCustomGame(input: {
    name: string;
    clientId: string;
    iconUrl?: string | null;
    source?: 'catalog' | 'custom';
    details?: string;
    state?: string;
    defaultActivityType?: ActivityType;
    defaultStatusDisplayType?: StatusDisplayType;
    smallImage?: string | null;
    smallText?: string;
    regionTag?: string;
    tags?: string[];
  }): SavedGame {
    const baseSlug =
      input.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'custom-game';

    let id = baseSlug;
    let suffix = 2;
    while (this.games.some((g) => g.id === id)) {
      id = `${baseSlug}-${suffix++}`;
    }

    const validated = SavedGameSchema.parse({
      id,
      name: input.name.trim(),
      clientId: input.clientId.trim(),
      iconUrl: input.iconUrl?.trim() || null,
      defaultActivityType: input.defaultActivityType ?? 0,
      defaultStatusDisplayType: input.defaultStatusDisplayType ?? 0,
      smallImage: input.smallImage?.trim() || null,
      smallText: input.smallText?.trim() || undefined,
      source: input.source ?? 'custom',
      regionTag: input.regionTag?.trim() || undefined,
      tags: input.tags ?? [],
      enabled: true,
      pinned: false,
      presets: [
        {
          id: 'default',
          label: 'Default',
          details: (input.details ?? 'In Game').trim(),
          state: (input.state ?? 'Playing').trim(),
        },
      ],
    });

    this.games.push(validated);
    this.saveGames();
    return validated;
  }

  public duplicateGame(id: string): SavedGame {
    const original = this.getById(id);
    if (!original) throw new Error(`Game "${id}" not found.`);

    const baseSlug = `${original.id}-copy`;
    let newId = baseSlug;
    let suffix = 2;
    while (this.games.some((g) => g.id === newId)) {
      newId = `${baseSlug}-${suffix++}`;
    }

    const duplicated = SavedGameSchema.parse({
      ...structuredClone(original),
      id: newId,
      name: `${original.name} (Copy)`.slice(0, 80),
      pinned: false,
    });

    this.games.push(duplicated);
    this.saveGames();
    return duplicated;
  }

  public updateGame(id: string, patch: Partial<Omit<SavedGame, 'id'>>): SavedGame {
    const idx = this.games.findIndex((g) => g.id === id);
    if (idx === -1) throw new Error(`Game "${id}" not found.`);

    const updated = SavedGameSchema.parse({
      ...this.games[idx],
      ...patch,
      id,
    });

    this.games[idx] = updated;
    this.saveGames();
    return updated;
  }

  public removeGame(id: string): void {
    this.games = this.games.filter((g) => g.id !== id);
    this.saveGames();
  }

  public addPreset(gameId: string, preset: Omit<ActivityPreset, 'id'>): SavedGame {
    const game = this.getById(gameId);
    if (!game) throw new Error(`Game "${gameId}" not found.`);

    const slug =
      preset.label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'preset';
    let presetId = slug;
    let n = 2;
    while (game.presets.some((p) => p.id === presetId)) {
      presetId = `${slug}-${n++}`;
    }

    const validPreset = ActivityPresetSchema.parse({ ...preset, id: presetId });
    return this.updateGame(gameId, {
      presets: [...game.presets, validPreset],
    });
  }

  public removePreset(gameId: string, presetId: string): SavedGame {
    const game = this.getById(gameId);
    if (!game) throw new Error(`Game "${gameId}" not found.`);
    if (game.presets.length <= 1) {
      throw new Error('Each game must keep at least one preset.');
    }
    return this.updateGame(gameId, {
      presets: game.presets.filter((p) => p.id !== presetId),
    });
  }

  public exportJson(): string {
    return JSON.stringify(this.games, null, 2);
  }

  public exportGamePack(ids?: string[]): string {
    const selected =
      ids && ids.length > 0
        ? this.games.filter((g) => ids.includes(g.id))
        : [...this.games];
    const pack: GamePackFile = {
      format: 'gpe-game-pack',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      games: selected,
    };
    return JSON.stringify(pack, null, 2);
  }

  public importJson(rawText: string): { added: number; updated: number } {
    return this.importGamePack(rawText);
  }

  public importGamePack(rawText: string): { added: number; updated: number; totalInPack: number } {
    const parsed: unknown = JSON.parse(rawText);
    const obj = typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : null;
    const incoming = Array.isArray(parsed)
      ? parsed
      : obj && obj.format === 'gpe-game-pack' && Array.isArray(obj.games)
        ? obj.games
        : obj && Array.isArray(obj.data)
          ? obj.data
          : [parsed];

    let added = 0;
    let updated = 0;

    for (const item of incoming) {
      const valid = SavedGameSchema.parse(item);
      const idx = this.games.findIndex((g) => g.id === valid.id);
      if (idx >= 0) {
        this.games[idx] = valid;
        updated++;
      } else {
        this.games.push(valid);
        added++;
      }
    }

    this.saveGames();
    return { added, updated, totalInPack: incoming.length };
  }

  public upsertGame(game: SavedGame): SavedGame {
    const baseSlug = game.id;
    let id = baseSlug;
    let suffix = 2;
    while (this.games.some((g) => g.id === id)) {
      id = `${baseSlug}-${suffix++}`;
    }
    const valid = SavedGameSchema.parse({ ...game, id });
    this.games.push(valid);
    this.saveGames();
    return valid;
  }
}
