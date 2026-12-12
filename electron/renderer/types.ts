import type { IpcInvokeMap } from '../../src/shared/ipc-contract';
import type {
  ActivityPreset,
  ActivityType,
  AppSettings,
  CatalogGame,
  CatalogStatus,
  DiagnosticEvent,
  ImageValidationResult,
  PortalAsset,
  PresenceButton,
  SavedGame,
  SessionSnapshot,
  SmallBadgePreset,
  StatusDisplayType,
  TimerMode,
  TurnOnOptions,
  UpdateActivityOptions,
} from '../../src/shared/types';

export type {
  ActivityPreset,
  ActivityType,
  AppSettings,
  CatalogGame,
  CatalogStatus,
  DiagnosticEvent,
  ImageValidationResult,
  PortalAsset,
  PresenceButton,
  SavedGame,
  SessionSnapshot,
  SmallBadgePreset,
  StatusDisplayType,
  TimerMode,
  TurnOnOptions,
  UpdateActivityOptions,
};

export interface PresenceApi {
  getGames(includeHidden?: boolean): Promise<SavedGame[]>;
  addCatalogGame(game: CatalogGame): Promise<SavedGame>;
  addCustomGame(input: IpcInvokeMap['games:addCustom']['args'][0]): Promise<SavedGame>;
  updateGame(id: string, patch: Partial<Omit<SavedGame, 'id'>>): Promise<SavedGame>;
  removeGame(id: string): Promise<void>;
  duplicateGame(id: string): Promise<SavedGame>;
  addPreset(gameId: string, preset: Omit<ActivityPreset, 'id'>): Promise<SavedGame>;
  removePreset(gameId: string, presetId: string): Promise<SavedGame>;
  searchCatalog(query: string): Promise<CatalogGame[]>;
  getCatalogStatus(): Promise<CatalogStatus>;
  refreshCatalog(): Promise<{ status: CatalogStatus; resolvedCount: number }>;
  listAssetsForApp(
    appId: string,
    forceRefresh?: boolean
  ): Promise<{ assets: PortalAsset[]; error?: string; fromCache: boolean }>;
  validateAssetUrl(input: string): Promise<ImageValidationResult>;
  getSmallBadges(): Promise<SmallBadgePreset[]>;
  getSession(): Promise<SessionSnapshot>;
  turnOn(opts: TurnOnOptions): Promise<SessionSnapshot>;
  updateActivity(opts: UpdateActivityOptions): Promise<SessionSnapshot>;
  turnOff(): Promise<SessionSnapshot>;
  toggleAfk(): Promise<SessionSnapshot>;
  resumePresence(): Promise<SessionSnapshot>;
  getSettings(): Promise<AppSettings>;
  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  getLogs(): Promise<DiagnosticEvent[]>;
  exportLibrary(): Promise<{ saved: boolean; path?: string }>;
  importLibrary(): Promise<{ imported: boolean; added: number; updated: number }>;
  onSessionChange(cb: (snapshot: SessionSnapshot) => void): () => void;
  onGamesUpdated(cb: () => void): () => void;
}

declare global {
  interface Window {
    presenceApi: PresenceApi;
  }
}
