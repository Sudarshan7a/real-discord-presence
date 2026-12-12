import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { AppSettings, ActivityPreset, CatalogGame, SavedGame } from '../shared/types';
import { ActivityPresetSchema, AppSettingsSchema, SavedGameSchema } from './schema';
import { STARTER_GAMES } from './defaults';
import { DiscordGameCatalog } from './discord-catalog';

const SavedGameListSchema = z.array(SavedGameSchema);

function atomicWriteJson(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const tmpPath = `${filePath}.tmp`;
  const bakPath = `${filePath}.bak`;

  if (fs.existsSync(filePath)) {
    try {
      fs.copyFileSync(filePath, bakPath);
    } catch {
      // Non-fatal backup failure
    }
  }

  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonWithRecovery<T>(filePath: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>): T | null {
  for (const candidate of [filePath, `${filePath}.bak`]) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      return schema.parse(parsed);
    } catch {
      // Try backup next
    }
  }
  return null;
}

export class LibraryStore {
  private readonly libraryPath: string;
  private readonly settingsPath: string;
  private games: SavedGame[] = [];
  private settings: AppSettings = { minimizeToTray: true, startWithWindows: false };

  constructor(userDataDir: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.libraryPath = path.join(userDataDir, 'library.json');
    this.settingsPath = path.join(userDataDir, 'settings.json');
    this.load();
  }

  private load(): void {
    const loadedGames = readJsonWithRecovery(this.libraryPath, SavedGameListSchema);
    if (loadedGames && loadedGames.length > 0) {
      this.games = loadedGames;
    } else {
      this.games = structuredClone(STARTER_GAMES);
      this.saveGames();
    }

    const loadedSettings = readJsonWithRecovery(this.settingsPath, AppSettingsSchema);
    if (loadedSettings) {
      this.settings = loadedSettings;
    } else {
      this.saveSettings();
    }
  }

  private saveGames(): void {
    atomicWriteJson(this.libraryPath, this.games);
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
      source: input.source ?? 'custom',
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

  public importJson(rawText: string): { added: number; updated: number } {
    const parsed = JSON.parse(rawText);
    const incoming = Array.isArray(parsed) ? parsed : [parsed];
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
    return { added, updated };
  }
}
