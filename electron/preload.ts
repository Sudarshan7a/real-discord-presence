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
  listAllCatalog: () => invokeIpc('catalog:listAll'),
  getCatalogStatus: () => invokeIpc('catalog:status'),
  refreshCatalog: () => invokeIpc('catalog:refresh'),
  resolveCatalogIcon: (appId: string) => invokeIpc('catalog:resolveIcon', appId),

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
  listDossiers: () => invokeIpc('dossiers:list'),
  listArchetypes: () => invokeIpc('packs:archetypes'),
  reloadPacks: () => invokeIpc('packs:reload'),
  composePackActivity: (opts: IpcInvokeMap['packs:compose']['args'][0]) =>
    invokeIpc('packs:compose', opts),
  selectPackIntoLibrary: (gameId: string) => invokeIpc('packs:selectIntoLibrary', gameId),
  getArbitratorState: () => invokeIpc('arbitrator:getState'),
  setManualLock: (locked: boolean) => invokeIpc('arbitrator:setManualLock', locked),
  setManualActivity: (
    activityId: string,
    slots: Record<string, string>,
    lock?: boolean,
    overrides?: IpcInvokeMap['arbitrator:setManualActivity']['args'][3]
  ) => invokeIpc('arbitrator:setManualActivity', activityId, slots, lock, overrides),
  setYieldToNative: (yieldNative: boolean) => invokeIpc('arbitrator:setYieldToNative', yieldNative),
  applyArbitratorSuggestion: () => invokeIpc('arbitrator:applySuggestion'),
  setMiniMode: (enabled: boolean) => invokeIpc('window:setMiniMode', enabled),
  setAlwaysOnTop: (alwaysOnTop: boolean) => invokeIpc('window:setAlwaysOnTop', alwaysOnTop),
  minimizeWindow: () => invokeIpc('window:minimize'),
  toggleMaximizeWindow: () => invokeIpc('window:toggleMaximize'),
  closeWindow: () => invokeIpc('window:close'),
  isWindowMaximized: () => invokeIpc('window:isMaximized'),
  getVisionStatus: () => invokeIpc('vision:getStatus'),
  grabVisionFrame: (hwndTitleHint?: string) => invokeIpc('vision:grabFrame', hwndTitleHint),
  saveRoiRule: (gameId: string, rule: IpcInvokeMap['vision:saveRoiRule']['args'][1]) =>
    invokeIpc('vision:saveRoiRule', gameId, rule),
  installValveGsi: (game: 'cs2' | 'dota2') => invokeIpc('wizards:installValveGsi', game),
  checkForzaLoopback: () => invokeIpc('wizards:checkForzaLoopback'),
  checkElevationParity: () => invokeIpc('wizards:checkElevationParity'),

  // V4 Deep Intelligence Inspector & Calibration
  subscribeV4Inspector: () => invokeIpc('v4:inspector:subscribe'),
  unsubscribeV4Inspector: () => invokeIpc('v4:inspector:unsubscribe'),
  getV4InspectorSnapshot: () => invokeIpc('v4:inspector:snapshot'),
  captureV4CalibrationFrame: (hwndTitleHint?: string) =>
    invokeIpc('v4:calibration:captureFrame', hwndTitleHint),
  testV4CalibrationPng: (input: IpcInvokeMap['v4:calibration:testPng']['args'][0]) =>
    invokeIpc('v4:calibration:testPng', input),
  saveV4CalibrationOffsets: (input: IpcInvokeMap['v4:calibration:saveOffsets']['args'][0]) =>
    invokeIpc('v4:calibration:saveOffsets', input),
  setV4PrestigePolicy: (policy: IpcInvokeMap['v4:prestige:setPolicy']['args'][0]) =>
    invokeIpc('v4:prestige:setPolicy', policy),

  // V4 Part 2: History Sync Stub Controls
  getStubState: (appId?: string) => invokeIpc('stub:getState', appId),
  setStubEnabled: (enabled: boolean) => invokeIpc('stub:setEnabled', { enabled }),
  setStubExecutableOverride: (appId: string, executableName: string | null) =>
    invokeIpc('stub:setExecutableOverride', { appId, executableName }),
  clearStubCache: () => invokeIpc('stub:clearCache'),

  // Phase N2: Engine B Console Loopback Bridge
  getBridgeStatus: () => invokeIpc('bridge:getStatus'),
  getBridgeSnippet: () => invokeIpc('bridge:getSnippet'),
  copyBridgeSnippet: () => invokeIpc('bridge:copySnippet'),

  // Activity Priority & Registered Games
  priorityRegistry: {
    getConfig: () => invokeIpc('priority-registry:get-config'),
    updateConfig: (patch: IpcInvokeMap['priority-registry:update-config']['args'][0]) =>
      invokeIpc('priority-registry:update-config', patch),
    getDiagnostics: () => invokeIpc('priority-registry:get-diagnostics'),
    onDiagnosticsUpdated: (
      cb: (snapshot: IpcEventMap['priority-registry:diagnostics-updated']) => void
    ): (() => void) => onIpcEvent('priority-registry:diagnostics-updated', cb),
  },

  // V4 Audio Ducking, Spatial Voice & SMTC Dual-Aura
  getAudioSnapshot: () => invokeIpc('audio:getSnapshot'),
  updateAudioFocusConfig: (patch: IpcInvokeMap['audio:updateFocusConfig']['args'][0]) =>
    invokeIpc('audio:updateFocusConfig', patch),
  updateAudioSpatialConfig: (patch: IpcInvokeMap['audio:updateSpatialConfig']['args'][0]) =>
    invokeIpc('audio:updateSpatialConfig', patch),
  setAudioParticipants: (participants: IpcInvokeMap['audio:setParticipants']['args'][0]) =>
    invokeIpc('audio:setParticipants', participants),
  triggerAudioTestFocus: (signal: IpcInvokeMap['audio:triggerTestFocus']['args'][0]) =>
    invokeIpc('audio:triggerTestFocus', signal),
  restoreAllAudio: () => invokeIpc('audio:restoreAll'),
  getNowPlayingMedia: () => invokeIpc('audio:getNowPlaying'),

  // App metadata & allowlisted external GitHub links
  getAppMeta: () => invokeIpc('app:getMeta'),
  openExternalLink: (url: string) => invokeIpc('links:openExternal', url),

  // Push events from main
  onSessionChange: (cb: (snapshot: IpcEventMap['presence:changed']) => void): (() => void) =>
    onIpcEvent('presence:changed', cb),
  onGamesUpdated: (cb: () => void): (() => void) =>
    onIpcEvent('games:updated', () => cb()),
  onArbitratorChange: (cb: (snapshot: IpcEventMap['arbitrator:changed']) => void): (() => void) =>
    onIpcEvent('arbitrator:changed', cb),
  onWindowFocusChange: (cb: (focused: boolean) => void): (() => void) =>
    onIpcEvent('window:focus-changed', cb),
  onWindowMaximizedChange: (cb: (maximized: boolean) => void): (() => void) =>
    onIpcEvent('window:maximized-changed', cb),
  onPacksReloaded: (cb: () => void): (() => void) =>
    onIpcEvent('packs:reloaded', () => cb()),
  onV4InspectorEvent: (cb: (entry: IpcEventMap['v4:inspector:event']) => void): (() => void) =>
    onIpcEvent('v4:inspector:event', cb),
  onStubStateChanged: (cb: (state: IpcEventMap['stub:stateChanged']) => void): (() => void) =>
    onIpcEvent('stub:stateChanged', cb),
  onBridgeStateChanged: (cb: (state: IpcEventMap['bridge:stateChanged']) => void): (() => void) =>
    onIpcEvent('bridge:stateChanged', cb),
  onAudioStateChanged: (cb: (state: IpcEventMap['audio:stateChanged']) => void): (() => void) =>
    onIpcEvent('audio:stateChanged', cb),
};

contextBridge.exposeInMainWorld('presenceApi', api);
