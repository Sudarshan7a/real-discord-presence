import { contextBridge, ipcRenderer } from 'electron';
import type {
  IpcEventChannel,
  IpcEventMap,
  IpcInvokeChannel,
  IpcInvokeMap,
} from '../src/shared/ipc-contract';

function invokeIpc<C extends IpcInvokeChannel>(
  channel: C,
  ...args: IpcInvokeMap[C]['args']
): Promise<IpcInvokeMap[C]['result']> {
  return ipcRenderer.invoke(channel, ...args) as Promise<IpcInvokeMap[C]['result']>;
}

function onIpcEvent<C extends IpcEventChannel>(
  channel: C,
  cb: (payload: IpcEventMap[C]) => void
): () => void {
  const listener = (_e: Electron.IpcRendererEvent, payload: unknown) => {
    cb(payload as IpcEventMap[C]);
  };
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api = {
  // Games library
  getGames: (includeHidden?: boolean) => invokeIpc('games:list', includeHidden ?? true),
  addCatalogGame: (game: IpcInvokeMap['games:addCatalog']['args'][0]) =>
    invokeIpc('games:addCatalog', game),
  addCustomGame: (input: IpcInvokeMap['games:addCustom']['args'][0]) =>
    invokeIpc('games:addCustom', input),
  updateGame: (
    id: IpcInvokeMap['games:update']['args'][0],
    patch: IpcInvokeMap['games:update']['args'][1]
  ) => invokeIpc('games:update', id, patch),
  removeGame: (id: string) => invokeIpc('games:remove', id),
  duplicateGame: (id: string) => invokeIpc('games:duplicate', id),
  addPreset: (
    gameId: string,
    preset: IpcInvokeMap['games:addPreset']['args'][1]
  ) => invokeIpc('games:addPreset', gameId, preset),
  removePreset: (gameId: string, presetId: string) =>
    invokeIpc('games:removePreset', gameId, presetId),

  // Discord catalog
  searchCatalog: (query: string) => invokeIpc('catalog:search', query),
  getCatalogStatus: () => invokeIpc('catalog:status'),
  refreshCatalog: () => invokeIpc('catalog:refresh'),

  // Assets & badges
  listAssetsForApp: (appId: string, forceRefresh?: boolean) =>
    invokeIpc('assets:listForApp', appId, forceRefresh),
  validateAssetUrl: (input: string) => invokeIpc('assets:validateUrl', input),
  getSmallBadges: () => invokeIpc('assets:smallBadges'),

  // Presence controller
  getSession: () => invokeIpc('presence:get'),
  turnOn: (opts: IpcInvokeMap['presence:turnOn']['args'][0]) =>
    invokeIpc('presence:turnOn', opts),
  updateActivity: (opts: IpcInvokeMap['presence:update']['args'][0]) =>
    invokeIpc('presence:update', opts),
  turnOff: () => invokeIpc('presence:turnOff'),
  toggleAfk: () => invokeIpc('presence:toggleAfk'),
  resumePresence: () => invokeIpc('presence:resume'),
  discoverPipes: () => invokeIpc('ipc:discoverPipes'),
  updateHotkeys: (patch: IpcInvokeMap['hotkeys:update']['args'][0]) =>
    invokeIpc('hotkeys:update', patch),

  // Settings, diagnostics & import/export
  getSettings: () => invokeIpc('settings:get'),
  updateSettings: (patch: IpcInvokeMap['settings:update']['args'][0]) =>
    invokeIpc('settings:update', patch),
  getLogs: () => invokeIpc('diagnostics:logs'),
  getIpcTrace: () => invokeIpc('diagnostics:getTrace'),
  copyDebugBundle: () => invokeIpc('diagnostics:copyDebugBundle'),
  openLogsFolder: () => invokeIpc('diagnostics:openLogsFolder'),
  exportLibrary: () => invokeIpc('library:export'),
  exportGamePack: (gameId: string) => invokeIpc('library:exportGame', gameId),
  importLibrary: () => invokeIpc('library:import'),
  importCrp: () => invokeIpc('library:importCrp'),

  // V3 Activity Packs & Arbitrator
  listPacks: () => invokeIpc('packs:list'),
  listArchetypes: () => invokeIpc('packs:archetypes'),
  composePackActivity: (opts: IpcInvokeMap['packs:compose']['args'][0]) =>
    invokeIpc('packs:compose', opts),
  selectPackIntoLibrary: (gameId: string) => invokeIpc('packs:selectIntoLibrary', gameId),
  getArbitratorState: () => invokeIpc('arbitrator:getState'),
  setManualLock: (locked: boolean) => invokeIpc('arbitrator:setManualLock', locked),
  setManualActivity: (activityId: string, slots: Record<string, string>, lock?: boolean) =>
    invokeIpc('arbitrator:setManualActivity', activityId, slots, lock),
  setYieldToNative: (yieldNative: boolean) => invokeIpc('arbitrator:setYieldToNative', yieldNative),
  applyArbitratorSuggestion: () => invokeIpc('arbitrator:applySuggestion'),
  setMiniMode: (enabled: boolean) => invokeIpc('window:setMiniMode', enabled),
  setAlwaysOnTop: (alwaysOnTop: boolean) => invokeIpc('window:setAlwaysOnTop', alwaysOnTop),
  getVisionStatus: () => invokeIpc('vision:getStatus'),
  grabVisionFrame: (hwndTitleHint?: string) => invokeIpc('vision:grabFrame', hwndTitleHint),
  saveRoiRule: (gameId: string, rule: IpcInvokeMap['vision:saveRoiRule']['args'][1]) =>
    invokeIpc('vision:saveRoiRule', gameId, rule),
  installValveGsi: (game: 'cs2' | 'dota2') => invokeIpc('wizards:installValveGsi', game),
  checkForzaLoopback: () => invokeIpc('wizards:checkForzaLoopback'),
  checkElevationParity: () => invokeIpc('wizards:checkElevationParity'),

  // Push events from main
  onSessionChange: (cb: (snapshot: IpcEventMap['presence:changed']) => void): (() => void) =>
    onIpcEvent('presence:changed', cb),
  onGamesUpdated: (cb: () => void): (() => void) =>
    onIpcEvent('games:updated', () => cb()),
  onArbitratorChange: (cb: (snapshot: IpcEventMap['arbitrator:changed']) => void): (() => void) =>
    onIpcEvent('arbitrator:changed', cb),
  onWindowFocusChange: (cb: (focused: boolean) => void): (() => void) =>
    onIpcEvent('window:focus-changed', cb),
};

contextBridge.exposeInMainWorld('presenceApi', api);
