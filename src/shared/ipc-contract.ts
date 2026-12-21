import type {
  AudioAutomationSnapshot,
  FocusModeConfig,
  FocusSignal,
  SmtcNowPlaying,
  SpatialVoiceConfig,
  VoiceParticipant,
} from '../v4/audio/schemas';
import type { InspectorEventEntry, PrestigePolicy, VisionTickEvent } from '../v4/telemetry-types';
import type { GameDossier } from './dossier-schema';
import type { GameActivityPack, VisualRoiRule } from './pack-schema';
import type { StubRuntimeState } from './stub-schema';
import type {
  PriorityRegistryConfig,
  PriorityRegistryDiagnostics,
} from '../native-engine/priority-registry-types';

export interface BridgeStatusSummary {
  running: boolean;
  connected: boolean;
  clientCount: number;
  port: number | null;
}
import type {
  ActivityPreset,
  ActivityType,
  AppSettings,
  ArbitratorSnapshot,
  CatalogGame,
  CatalogStatus,
  DiagnosticEvent,
  DiscoveredPipe,
  ImageValidationResult,
  IpcTraceEntry,
  ManualActivityOverrides,
  PortalAsset,
  SanitizedActivityPayload,
  SavedGame,
  SessionSnapshot,
  SmallBadgePreset,
  StatusDisplayType,
  TurnOnOptions,
  UpdateActivityOptions,
  VisionSidecarStatus,
} from './types';

export interface AddCustomGameInput {
  name: string;
  clientId: string;
  iconUrl?: string | null;
  details?: string;
  state?: string;
  defaultActivityType?: ActivityType;
  defaultStatusDisplayType?: StatusDisplayType;
  smallImage?: string | null;
  smallText?: string;
  regionTag?: string;
  tags?: string[];
}

export interface IpcInvokeMap {
  'games:list': { args: [includeHidden?: boolean]; result: SavedGame[] };
  'games:addCatalog': { args: [game: CatalogGame]; result: SavedGame };
  'games:addCustom': { args: [input: AddCustomGameInput]; result: SavedGame };
  'games:update': { args: [id: string, patch: Partial<Omit<SavedGame, 'id'>>]; result: SavedGame };
  'games:remove': { args: [id: string]; result: void };
  'games:duplicate': { args: [id: string]; result: SavedGame };
  'games:addPreset': { args: [gameId: string, preset: Omit<ActivityPreset, 'id'>]; result: SavedGame };
  'games:removePreset': { args: [gameId: string, presetId: string]; result: SavedGame };

  'catalog:search': { args: [query: string]; result: CatalogGame[] };
  'catalog:listAll': { args: []; result: CatalogGame[] };
  'catalog:status': { args: []; result: CatalogStatus };
  'catalog:refresh': { args: []; result: { status: CatalogStatus; resolvedCount: number } };
  'catalog:resolveIcon': { args: [appId: string]; result: string | null };

  'assets:listForApp': {
    args: [appId: string, forceRefresh?: boolean];
    result: { assets: PortalAsset[]; error?: string; fromCache: boolean };
  };
  'assets:validateUrl': { args: [input: string]; result: ImageValidationResult };
  'assets:smallBadges': { args: []; result: SmallBadgePreset[] };

  'presence:get': { args: []; result: SessionSnapshot };
  'presence:turnOn': { args: [opts: TurnOnOptions]; result: SessionSnapshot };
  'presence:update': { args: [opts: UpdateActivityOptions]; result: SessionSnapshot };
  'presence:turnOff': { args: []; result: SessionSnapshot };
  'presence:toggleAfk': { args: []; result: SessionSnapshot };
  'presence:resume': { args: []; result: SessionSnapshot };

  'ipc:discoverPipes': { args: []; result: DiscoveredPipe[] };
  'hotkeys:update': {
    args: [patch: { globalToggleHotkey?: string; globalAfkHotkey?: string }];
    result: {
      settings: AppSettings;
      errors: Partial<Record<'globalToggleHotkey' | 'globalAfkHotkey', string>>;
    };
  };

  'settings:get': { args: []; result: AppSettings };
  'settings:update': { args: [patch: Partial<AppSettings>]; result: AppSettings };
  'diagnostics:logs': { args: []; result: DiagnosticEvent[] };
  'diagnostics:getTrace': { args: []; result: IpcTraceEntry[] };
  'diagnostics:copyDebugBundle': { args: []; result: { copied: boolean } };
  'diagnostics:openLogsFolder': { args: []; result: { opened: boolean } };
  'library:export': { args: []; result: { saved: boolean; path?: string } };
  'library:exportGame': { args: [gameId: string]; result: { saved: boolean; path?: string } };
  'library:import': { args: []; result: { imported: boolean; added: number; updated: number } };
  'library:importCrp': { args: []; result: { imported: boolean; game?: SavedGame; error?: string } };

  'arbitrator:getState': { args: []; result: ArbitratorSnapshot };
  'arbitrator:setManualLock': { args: [locked: boolean]; result: ArbitratorSnapshot };
  'arbitrator:setManualActivity': {
    args: [
      activityId: string,
      slots: Record<string, string>,
      lock?: boolean,
      overrides?: ManualActivityOverrides,
    ];
    result: ArbitratorSnapshot;
  };
  'arbitrator:setYieldToNative': { args: [yieldNative: boolean]; result: ArbitratorSnapshot };
  'arbitrator:applySuggestion': { args: []; result: ArbitratorSnapshot };

  'window:setMiniMode': { args: [enabled: boolean]; result: { miniMode: boolean } };
  'window:setAlwaysOnTop': { args: [alwaysOnTop: boolean]; result: { alwaysOnTop: boolean } };
  'window:minimize': { args: []; result: void };
  'window:toggleMaximize': { args: []; result: { maximized: boolean } };
  'window:close': { args: []; result: void };
  'window:isMaximized': { args: []; result: { maximized: boolean } };

  'packs:list': { args: []; result: GameActivityPack[] };
  'dossiers:list': { args: []; result: GameDossier[] };
  'packs:archetypes': { args: []; result: GameActivityPack[] };
  'packs:reload': { args: []; result: { count: number } };
  'packs:compose': {
    args: [
      opts: {
        gameId: string;
        activityId: string;
        slotOverrides?: Record<string, string>;
        partyCurrent?: number;
        startTimestamp?: number;
        endTimestamp?: number;
        countdownSeconds?: number;
      },
    ];
    result: {
      payload: SanitizedActivityPayload;
      resolvedSlots: Record<string, string>;
      soloLocked: boolean;
    } | null;
  };
  'packs:selectIntoLibrary': { args: [gameId: string]; result: SavedGame };

  'vision:getStatus': { args: []; result: VisionSidecarStatus };
  'vision:grabFrame': {
    args: [hwndTitleHint?: string];
    result: { ok: boolean; dataUrl?: string; width?: number; height?: number; error?: string };
  };
  'vision:saveRoiRule': {
    args: [gameId: string, rule: VisualRoiRule];
    result: { savedPath: string; rule: VisualRoiRule };
  };

  'wizards:installValveGsi': {
    args: [game: 'cs2' | 'dota2'];
    result: { installed: boolean; path?: string; error?: string };
  };
  'wizards:checkForzaLoopback': {
    args: [];
    result: { exempt: boolean; command: string; details: string };
  };
  'wizards:checkElevationParity': {
    args: [];
    result: { mismatch: boolean; appElevated: boolean; discordElevated: boolean; summary: string };
  };

  'v4:inspector:subscribe': {
    args: [];
    result: { history: InspectorEventEntry[]; prestigePolicy: PrestigePolicy; activeDossiers: number };
  };
  'v4:inspector:unsubscribe': {
    args: [];
    result: { unsubscribed: boolean };
  };
  'v4:inspector:snapshot': {
    args: [];
    result: { history: InspectorEventEntry[]; prestigePolicy: PrestigePolicy; activeDossiers: number };
  };
  'v4:calibration:captureFrame': {
    args: [hwndTitleHint?: string];
    result: { ok: boolean; dataUrl?: string; width?: number; height?: number; error?: string };
  };
  'v4:calibration:testPng': {
    args: [input: { packId: string; pngBase64: string }];
    result: { ok: boolean; tick: VisionTickEvent | null; error?: string };
  };
  'v4:calibration:saveOffsets': {
    args: [input: { packId: string; rule: VisualRoiRule }];
    result: { savedPath: string; rule: VisualRoiRule };
  };
  'v4:prestige:setPolicy': {
    args: [policy: PrestigePolicy];
    result: { prestigePolicy: PrestigePolicy };
  };

  'stub:getState': { args: [appId?: string]; result: StubRuntimeState };
  'stub:setEnabled': { args: [input: { enabled: boolean }]; result: StubRuntimeState };
  'stub:setExecutableOverride': {
    args: [input: { appId: string; executableName: string | null }];
    result: StubRuntimeState;
  };
  'stub:clearCache': { args: []; result: { clearedFiles: number } };

  'bridge:getStatus': { args: []; result: BridgeStatusSummary };
  'bridge:getSnippet': { args: []; result: { snippet: string; port: number | null } };
  'bridge:copySnippet': { args: []; result: { copied: boolean; port: number | null; connected: boolean } };

  'priority-registry:get-config': { args: []; result: PriorityRegistryConfig };
  'priority-registry:update-config': {
    args: [patch: Partial<PriorityRegistryConfig>];
    result: PriorityRegistryConfig;
  };
  'priority-registry:get-diagnostics': { args: []; result: PriorityRegistryDiagnostics };

  'audio:getSnapshot': { args: []; result: AudioAutomationSnapshot };
  'audio:updateFocusConfig': { args: [patch: Partial<FocusModeConfig>]; result: AudioAutomationSnapshot };
  'audio:updateSpatialConfig': { args: [patch: Partial<SpatialVoiceConfig>]; result: AudioAutomationSnapshot };
  'audio:setParticipants': { args: [participants: VoiceParticipant[]]; result: AudioAutomationSnapshot };
  'audio:triggerTestFocus': { args: [signal: FocusSignal]; result: AudioAutomationSnapshot };
  'audio:restoreAll': { args: []; result: AudioAutomationSnapshot };
  'audio:getNowPlaying': { args: []; result: SmtcNowPlaying | null };

  'app:getMeta': {
    args: [];
    result: { appVersion: string; osPlatform: string; activeGameId: string | null };
  };
  'links:openExternal': { args: [url: string]; result: { opened: boolean } };
}

export interface IpcEventMap {
  'presence:changed': SessionSnapshot;
  'games:updated': void;
  'arbitrator:changed': ArbitratorSnapshot;
  'window:focus-changed': boolean;
  'window:maximized-changed': boolean;
  'packs:reloaded': void;
  'v4:inspector:event': InspectorEventEntry;
  'stub:stateChanged': StubRuntimeState;
  'bridge:stateChanged': BridgeStatusSummary;
  'priority-registry:diagnostics-updated': PriorityRegistryDiagnostics;
  'audio:stateChanged': AudioAutomationSnapshot;
}

export type IpcInvokeChannel = keyof IpcInvokeMap;
export type IpcEventChannel = keyof IpcEventMap;
