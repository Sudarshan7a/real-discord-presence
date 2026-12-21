import type { IpcEventMap, IpcInvokeMap } from '@shared/ipc-contract';

export interface PresenceApi {
  getGames(includeHidden?: boolean): Promise<IpcInvokeMap['games:list']['result']>;
  addCatalogGame(
    game: IpcInvokeMap['games:addCatalog']['args'][0]
  ): Promise<IpcInvokeMap['games:addCatalog']['result']>;
  addCustomGame(
    input: IpcInvokeMap['games:addCustom']['args'][0]
  ): Promise<IpcInvokeMap['games:addCustom']['result']>;
  updateGame(
    id: IpcInvokeMap['games:update']['args'][0],
    patch: IpcInvokeMap['games:update']['args'][1]
  ): Promise<IpcInvokeMap['games:update']['result']>;
  removeGame(id: IpcInvokeMap['games:remove']['args'][0]): Promise<void>;
  duplicateGame(
    id: IpcInvokeMap['games:duplicate']['args'][0]
  ): Promise<IpcInvokeMap['games:duplicate']['result']>;
  addPreset(
    gameId: IpcInvokeMap['games:addPreset']['args'][0],
    preset: IpcInvokeMap['games:addPreset']['args'][1]
  ): Promise<IpcInvokeMap['games:addPreset']['result']>;
  removePreset(
    gameId: IpcInvokeMap['games:removePreset']['args'][0],
    presetId: IpcInvokeMap['games:removePreset']['args'][1]
  ): Promise<IpcInvokeMap['games:removePreset']['result']>;

  searchCatalog(
    query: IpcInvokeMap['catalog:search']['args'][0]
  ): Promise<IpcInvokeMap['catalog:search']['result']>;
  listAllCatalog(): Promise<IpcInvokeMap['catalog:listAll']['result']>;
  getCatalogStatus(): Promise<IpcInvokeMap['catalog:status']['result']>;
  refreshCatalog(): Promise<IpcInvokeMap['catalog:refresh']['result']>;
  resolveCatalogIcon(
    appId: IpcInvokeMap['catalog:resolveIcon']['args'][0]
  ): Promise<IpcInvokeMap['catalog:resolveIcon']['result']>;

  listAssetsForApp(
    appId: IpcInvokeMap['assets:listForApp']['args'][0],
    forceRefresh?: boolean
  ): Promise<IpcInvokeMap['assets:listForApp']['result']>;
  validateAssetUrl(
    input: IpcInvokeMap['assets:validateUrl']['args'][0]
  ): Promise<IpcInvokeMap['assets:validateUrl']['result']>;
  getSmallBadges(): Promise<IpcInvokeMap['assets:smallBadges']['result']>;

  getSession(): Promise<IpcInvokeMap['presence:get']['result']>;
  turnOn(
    opts: IpcInvokeMap['presence:turnOn']['args'][0]
  ): Promise<IpcInvokeMap['presence:turnOn']['result']>;
  updateActivity(
    opts: IpcInvokeMap['presence:update']['args'][0]
  ): Promise<IpcInvokeMap['presence:update']['result']>;
  turnOff(): Promise<IpcInvokeMap['presence:turnOff']['result']>;
  toggleAfk(): Promise<IpcInvokeMap['presence:toggleAfk']['result']>;
  resumePresence(): Promise<IpcInvokeMap['presence:resume']['result']>;
  discoverPipes(): Promise<IpcInvokeMap['ipc:discoverPipes']['result']>;
  updateHotkeys(
    patch: IpcInvokeMap['hotkeys:update']['args'][0]
  ): Promise<IpcInvokeMap['hotkeys:update']['result']>;

  getSettings(): Promise<IpcInvokeMap['settings:get']['result']>;
  updateSettings(
    patch: IpcInvokeMap['settings:update']['args'][0]
  ): Promise<IpcInvokeMap['settings:update']['result']>;
  getLogs(): Promise<IpcInvokeMap['diagnostics:logs']['result']>;
  getIpcTrace(): Promise<IpcInvokeMap['diagnostics:getTrace']['result']>;
  copyDebugBundle(): Promise<IpcInvokeMap['diagnostics:copyDebugBundle']['result']>;
  openLogsFolder(): Promise<IpcInvokeMap['diagnostics:openLogsFolder']['result']>;
  exportLibrary(): Promise<IpcInvokeMap['library:export']['result']>;
  exportGamePack(
    gameId: IpcInvokeMap['library:exportGame']['args'][0]
  ): Promise<IpcInvokeMap['library:exportGame']['result']>;
  importLibrary(): Promise<IpcInvokeMap['library:import']['result']>;
  importCrp(): Promise<IpcInvokeMap['library:importCrp']['result']>;

  listPacks(): Promise<IpcInvokeMap['packs:list']['result']>;
  listDossiers(): Promise<IpcInvokeMap['dossiers:list']['result']>;
  listArchetypes(): Promise<IpcInvokeMap['packs:archetypes']['result']>;
  reloadPacks(): Promise<IpcInvokeMap['packs:reload']['result']>;
  composePackActivity(
    opts: IpcInvokeMap['packs:compose']['args'][0]
  ): Promise<IpcInvokeMap['packs:compose']['result']>;
  selectPackIntoLibrary(
    gameId: IpcInvokeMap['packs:selectIntoLibrary']['args'][0]
  ): Promise<IpcInvokeMap['packs:selectIntoLibrary']['result']>;
  getArbitratorState(): Promise<IpcInvokeMap['arbitrator:getState']['result']>;
  setManualLock(
    locked: IpcInvokeMap['arbitrator:setManualLock']['args'][0]
  ): Promise<IpcInvokeMap['arbitrator:setManualLock']['result']>;
  setManualActivity(
    activityId: IpcInvokeMap['arbitrator:setManualActivity']['args'][0],
    slots: IpcInvokeMap['arbitrator:setManualActivity']['args'][1],
    lock?: IpcInvokeMap['arbitrator:setManualActivity']['args'][2],
    overrides?: IpcInvokeMap['arbitrator:setManualActivity']['args'][3]
  ): Promise<IpcInvokeMap['arbitrator:setManualActivity']['result']>;
  setYieldToNative(
    yieldNative: IpcInvokeMap['arbitrator:setYieldToNative']['args'][0]
  ): Promise<IpcInvokeMap['arbitrator:setYieldToNative']['result']>;
  applyArbitratorSuggestion(): Promise<IpcInvokeMap['arbitrator:applySuggestion']['result']>;
  setMiniMode(
    enabled: IpcInvokeMap['window:setMiniMode']['args'][0]
  ): Promise<IpcInvokeMap['window:setMiniMode']['result']>;
  setAlwaysOnTop(
    alwaysOnTop: IpcInvokeMap['window:setAlwaysOnTop']['args'][0]
  ): Promise<IpcInvokeMap['window:setAlwaysOnTop']['result']>;
  minimizeWindow(): Promise<void>;
  toggleMaximizeWindow(): Promise<{ maximized: boolean }>;
  closeWindow(): Promise<void>;
  isWindowMaximized(): Promise<{ maximized: boolean }>;
  getVisionStatus(): Promise<IpcInvokeMap['vision:getStatus']['result']>;
  grabVisionFrame(
    hwndTitleHint?: IpcInvokeMap['vision:grabFrame']['args'][0]
  ): Promise<IpcInvokeMap['vision:grabFrame']['result']>;
  saveRoiRule(
    gameId: IpcInvokeMap['vision:saveRoiRule']['args'][0],
    rule: IpcInvokeMap['vision:saveRoiRule']['args'][1]
  ): Promise<IpcInvokeMap['vision:saveRoiRule']['result']>;
  installValveGsi(
    game: IpcInvokeMap['wizards:installValveGsi']['args'][0]
  ): Promise<IpcInvokeMap['wizards:installValveGsi']['result']>;
  checkForzaLoopback(): Promise<IpcInvokeMap['wizards:checkForzaLoopback']['result']>;
  checkElevationParity(): Promise<IpcInvokeMap['wizards:checkElevationParity']['result']>;

  subscribeV4Inspector(): Promise<IpcInvokeMap['v4:inspector:subscribe']['result']>;
  unsubscribeV4Inspector(): Promise<IpcInvokeMap['v4:inspector:unsubscribe']['result']>;
  getV4InspectorSnapshot(): Promise<IpcInvokeMap['v4:inspector:snapshot']['result']>;
  captureV4CalibrationFrame(
    hwndTitleHint?: string
  ): Promise<IpcInvokeMap['v4:calibration:captureFrame']['result']>;
  testV4CalibrationPng(
    input: IpcInvokeMap['v4:calibration:testPng']['args'][0]
  ): Promise<IpcInvokeMap['v4:calibration:testPng']['result']>;
  saveV4CalibrationOffsets(
    input: IpcInvokeMap['v4:calibration:saveOffsets']['args'][0]
  ): Promise<IpcInvokeMap['v4:calibration:saveOffsets']['result']>;
  setV4PrestigePolicy(
    policy: IpcInvokeMap['v4:prestige:setPolicy']['args'][0]
  ): Promise<IpcInvokeMap['v4:prestige:setPolicy']['result']>;

  getStubState(appId?: string): Promise<IpcInvokeMap['stub:getState']['result']>;
  setStubEnabled(enabled: boolean): Promise<IpcInvokeMap['stub:setEnabled']['result']>;
  setStubExecutableOverride(
    appId: string,
    executableName: string | null
  ): Promise<IpcInvokeMap['stub:setExecutableOverride']['result']>;
  clearStubCache(): Promise<IpcInvokeMap['stub:clearCache']['result']>;
  getBridgeStatus(): Promise<IpcInvokeMap['bridge:getStatus']['result']>;
  getBridgeSnippet(): Promise<IpcInvokeMap['bridge:getSnippet']['result']>;
  copyBridgeSnippet(): Promise<IpcInvokeMap['bridge:copySnippet']['result']>;

  priorityRegistry: {
    getConfig(): Promise<IpcInvokeMap['priority-registry:get-config']['result']>;
    updateConfig(
      patch: IpcInvokeMap['priority-registry:update-config']['args'][0]
    ): Promise<IpcInvokeMap['priority-registry:update-config']['result']>;
    getDiagnostics(): Promise<IpcInvokeMap['priority-registry:get-diagnostics']['result']>;
    onDiagnosticsUpdated(
      cb: (snapshot: IpcEventMap['priority-registry:diagnostics-updated']) => void
    ): () => void;
  };

  getAudioSnapshot(): Promise<IpcInvokeMap['audio:getSnapshot']['result']>;
  updateAudioFocusConfig(
    patch: IpcInvokeMap['audio:updateFocusConfig']['args'][0]
  ): Promise<IpcInvokeMap['audio:updateFocusConfig']['result']>;
  updateAudioSpatialConfig(
    patch: IpcInvokeMap['audio:updateSpatialConfig']['args'][0]
  ): Promise<IpcInvokeMap['audio:updateSpatialConfig']['result']>;
  setAudioParticipants(
    participants: IpcInvokeMap['audio:setParticipants']['args'][0]
  ): Promise<IpcInvokeMap['audio:setParticipants']['result']>;
  triggerAudioTestFocus(
    signal: IpcInvokeMap['audio:triggerTestFocus']['args'][0]
  ): Promise<IpcInvokeMap['audio:triggerTestFocus']['result']>;
  restoreAllAudio(): Promise<IpcInvokeMap['audio:restoreAll']['result']>;
  getNowPlayingMedia(): Promise<IpcInvokeMap['audio:getNowPlaying']['result']>;

  getAppMeta(): Promise<IpcInvokeMap['app:getMeta']['result']>;
  openExternalLink(url: string): Promise<IpcInvokeMap['links:openExternal']['result']>;

  onSessionChange(cb: (snapshot: IpcEventMap['presence:changed']) => void): () => void;
  onGamesUpdated(cb: () => void): () => void;
  onArbitratorChange(cb: (snapshot: IpcEventMap['arbitrator:changed']) => void): () => void;
  onWindowFocusChange(cb: (focused: boolean) => void): () => void;
  onWindowMaximizedChange(cb: (maximized: boolean) => void): () => void;
  onPacksReloaded(cb: () => void): () => void;
  onV4InspectorEvent(cb: (entry: IpcEventMap['v4:inspector:event']) => void): () => void;
  onStubStateChanged(cb: (state: IpcEventMap['stub:stateChanged']) => void): () => void;
  onBridgeStateChanged(cb: (state: IpcEventMap['bridge:stateChanged']) => void): () => void;
  onPriorityRegistryDiagnosticsUpdated(
    cb: (snapshot: IpcEventMap['priority-registry:diagnostics-updated']) => void
  ): () => void;
  onAudioStateChanged(cb: (state: IpcEventMap['audio:stateChanged']) => void): () => void;
}

declare global {
  interface Window {
    presenceApi?: PresenceApi;
  }
}
