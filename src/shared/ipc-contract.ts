import type {
  ActivityPreset,
  AppSettings,
  CatalogGame,
  CatalogStatus,
  DiagnosticEvent,
  SavedGame,
  SessionSnapshot,
  TurnOnOptions,
  UpdateActivityOptions,
} from './types';

export interface IpcInvokeMap {
  'games:list': { args: [includeHidden?: boolean]; result: SavedGame[] };
  'games:addCatalog': { args: [game: CatalogGame]; result: SavedGame };
  'games:addCustom': {
    args: [input: { name: string; clientId: string; iconUrl?: string | null; details?: string; state?: string }];
    result: SavedGame;
  };
  'games:update': { args: [id: string, patch: Partial<Omit<SavedGame, 'id'>>]; result: SavedGame };
  'games:remove': { args: [id: string]; result: void };
  'games:addPreset': { args: [gameId: string, preset: Omit<ActivityPreset, 'id'>]; result: SavedGame };
  'games:removePreset': { args: [gameId: string, presetId: string]; result: SavedGame };

  'catalog:search': { args: [query: string]; result: CatalogGame[] };
  'catalog:status': { args: []; result: CatalogStatus };
  'catalog:refresh': { args: []; result: { status: CatalogStatus; resolvedCount: number } };

  'presence:get': { args: []; result: SessionSnapshot };
  'presence:turnOn': { args: [opts: TurnOnOptions]; result: SessionSnapshot };
  'presence:update': { args: [opts: UpdateActivityOptions]; result: SessionSnapshot };
  'presence:turnOff': { args: []; result: SessionSnapshot };

  'settings:get': { args: []; result: AppSettings };
  'settings:update': { args: [patch: Partial<AppSettings>]; result: AppSettings };
  'diagnostics:logs': { args: []; result: DiagnosticEvent[] };
  'library:export': { args: []; result: { saved: boolean; path?: string } };
  'library:import': { args: []; result: { imported: boolean; added: number; updated: number } };
}

export interface IpcEventMap {
  'presence:changed': SessionSnapshot;
  'games:updated': void;
}

export type IpcInvokeChannel = keyof IpcInvokeMap;
export type IpcEventChannel = keyof IpcEventMap;
