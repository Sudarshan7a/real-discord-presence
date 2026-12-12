import { contextBridge, ipcRenderer } from 'electron';
import {
  ActivityPreset,
  AppSettings,
  CatalogGame,
  CatalogStatus,
  DiagnosticEvent,
  SavedGame,
  SessionSnapshot,
  TurnOnOptions,
  UpdateActivityOptions,
} from '../src/shared/types';

const api = {
  // Games library
  getGames: (includeHidden?: boolean): Promise<SavedGame[]> =>
    ipcRenderer.invoke('games:list', includeHidden ?? true),
  addCatalogGame: (game: CatalogGame): Promise<SavedGame> =>
    ipcRenderer.invoke('games:addCatalog', game),
  addCustomGame: (input: {
    name: string;
    clientId: string;
    iconUrl?: string | null;
    details?: string;
    state?: string;
  }): Promise<SavedGame> => ipcRenderer.invoke('games:addCustom', input),
  updateGame: (id: string, patch: Partial<Omit<SavedGame, 'id'>>): Promise<SavedGame> =>
    ipcRenderer.invoke('games:update', id, patch),
  removeGame: (id: string): Promise<void> => ipcRenderer.invoke('games:remove', id),
  addPreset: (gameId: string, preset: Omit<ActivityPreset, 'id'>): Promise<SavedGame> =>
    ipcRenderer.invoke('games:addPreset', gameId, preset),
  removePreset: (gameId: string, presetId: string): Promise<SavedGame> =>
    ipcRenderer.invoke('games:removePreset', gameId, presetId),

  // Discord catalog
  searchCatalog: (query: string): Promise<CatalogGame[]> =>
    ipcRenderer.invoke('catalog:search', query),
  getCatalogStatus: (): Promise<CatalogStatus> =>
    ipcRenderer.invoke('catalog:status'),
  refreshCatalog: (): Promise<{ status: CatalogStatus; resolvedCount: number }> =>
    ipcRenderer.invoke('catalog:refresh'),

  // Presence controller
  getSession: (): Promise<SessionSnapshot> => ipcRenderer.invoke('presence:get'),
  turnOn: (opts: TurnOnOptions): Promise<SessionSnapshot> =>
    ipcRenderer.invoke('presence:turnOn', opts),
  updateActivity: (opts: UpdateActivityOptions): Promise<SessionSnapshot> =>
    ipcRenderer.invoke('presence:update', opts),
  turnOff: (): Promise<SessionSnapshot> => ipcRenderer.invoke('presence:turnOff'),

  // Settings, diagnostics & import/export
  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke('settings:update', patch),
  getLogs: (): Promise<DiagnosticEvent[]> => ipcRenderer.invoke('diagnostics:logs'),
  exportLibrary: (): Promise<{ saved: boolean; path?: string }> =>
    ipcRenderer.invoke('library:export'),
  importLibrary: (): Promise<{ imported: boolean; added: number; updated: number }> =>
    ipcRenderer.invoke('library:import'),

  // Push events from main
  onSessionChange: (cb: (snapshot: SessionSnapshot) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, snapshot: SessionSnapshot) => cb(snapshot);
    ipcRenderer.on('presence:changed', listener);
    return () => ipcRenderer.removeListener('presence:changed', listener);
  },
  onGamesUpdated: (cb: () => void): (() => void) => {
    const listener = () => cb();
    ipcRenderer.on('games:updated', listener);
    return () => ipcRenderer.removeListener('games:updated', listener);
  },
};

contextBridge.exposeInMainWorld('presenceApi', api);
