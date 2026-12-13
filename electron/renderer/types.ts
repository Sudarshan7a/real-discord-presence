import type { ArbitratorSnapshot } from '../../src/core/priority-arbitrator';
import type { VisionSidecarStatus } from '../../src/detectors/cluster-d/vision-supervisor';
import type { IpcInvokeMap } from '../../src/shared/ipc-contract';
import type {
  ComposableActivityTemplate,
  DetectionCluster,
  GameActivityPack,
  ModifierSlot,
  SocialValuePillar,
  VisualRoiRule,
} from '../../src/shared/pack-schema';
import type {
  ActivityPreset,
  ActivityType,
  AppSettings,
  CatalogGame,
  CatalogStatus,
  DiagnosticEvent,
  DiscoveredPipe,
  ImageValidationResult,
  IpcTraceEntry,
  PortalAsset,
  PresenceButton,
  SanitizedActivityPayload,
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
  ArbitratorSnapshot,
  CatalogGame,
  CatalogStatus,
  ComposableActivityTemplate,
  DetectionCluster,
  DiagnosticEvent,
  DiscoveredPipe,
  GameActivityPack,
  ImageValidationResult,
  IpcTraceEntry,
  ModifierSlot,
  PortalAsset,
  PresenceButton,
  SanitizedActivityPayload,
  SavedGame,
  SessionSnapshot,
  SmallBadgePreset,
  SocialValuePillar,
  StatusDisplayType,
  TimerMode,
  TurnOnOptions,
  UpdateActivityOptions,
  VisionSidecarStatus,
  VisualRoiRule,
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
  discoverPipes(): Promise<DiscoveredPipe[]>;
  updateHotkeys(
    patch: IpcInvokeMap['hotkeys:update']['args'][0]
  ): Promise<IpcInvokeMap['hotkeys:update']['result']>;
  getSettings(): Promise<AppSettings>;
  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  getLogs(): Promise<DiagnosticEvent[]>;
  getIpcTrace(): Promise<IpcTraceEntry[]>;
  copyDebugBundle(): Promise<{ copied: boolean }>;
  openLogsFolder(): Promise<{ opened: boolean }>;
  exportLibrary(): Promise<{ saved: boolean; path?: string }>;
  exportGamePack(gameId: string): Promise<{ saved: boolean; path?: string }>;
  importLibrary(): Promise<{ imported: boolean; added: number; updated: number }>;
  importCrp(): Promise<{ imported: boolean; game?: SavedGame; error?: string }>;
  listPacks(): Promise<GameActivityPack[]>;
  listArchetypes(): Promise<GameActivityPack[]>;
  composePackActivity(opts: IpcInvokeMap['packs:compose']['args'][0]): Promise<{
    payload: SanitizedActivityPayload;
    resolvedSlots: Record<string, string>;
    soloLocked: boolean;
  } | null>;
  selectPackIntoLibrary(gameId: string): Promise<SavedGame>;
  getArbitratorState(): Promise<ArbitratorSnapshot>;
  setManualLock(locked: boolean): Promise<ArbitratorSnapshot>;
  setManualActivity(activityId: string, slots: Record<string, string>, lock?: boolean): Promise<ArbitratorSnapshot>;
  setYieldToNative(yieldNative: boolean): Promise<ArbitratorSnapshot>;
  applyArbitratorSuggestion(): Promise<ArbitratorSnapshot>;
  setMiniMode(enabled: boolean): Promise<{ miniMode: boolean }>;
  setAlwaysOnTop(alwaysOnTop: boolean): Promise<{ alwaysOnTop: boolean }>;
  getVisionStatus(): Promise<VisionSidecarStatus>;
  grabVisionFrame(hwndTitleHint?: string): Promise<{
    ok: boolean;
    dataUrl?: string;
    width?: number;
    height?: number;
    error?: string;
  }>;
  saveRoiRule(gameId: string, rule: VisualRoiRule): Promise<{ savedPath: string; rule: VisualRoiRule }>;
  installValveGsi(game: 'cs2' | 'dota2'): Promise<{ installed: boolean; path?: string; error?: string }>;
  checkForzaLoopback(): Promise<{ exempt: boolean; command: string; details: string }>;
  checkElevationParity(): Promise<{
    mismatch: boolean;
    appElevated: boolean;
    discordElevated: boolean;
    summary: string;
  }>;
  onSessionChange(cb: (snapshot: SessionSnapshot) => void): () => void;
  onGamesUpdated(cb: () => void): () => void;
  onArbitratorChange(cb: (snapshot: ArbitratorSnapshot) => void): () => void;
}

declare global {
  interface Window {
    presenceApi?: PresenceApi;
  }
}
