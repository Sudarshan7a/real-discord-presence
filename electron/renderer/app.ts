interface ActivityPreset {
  id: string;
  label: string;
  details: string;
  state: string;
  partySize?: [number, number];
}

interface SavedGame {
  id: string;
  clientId: string;
  name: string;
  iconUrl?: string | null;
  source: 'catalog' | 'custom';
  enabled: boolean;
  pinned: boolean;
  presets: ActivityPreset[];
}

interface CatalogGame {
  id: string;
  name: string;
  aliases: string[];
  iconUrl: string | null;
}

interface CatalogStatus {
  totalGames: number;
  updatedAt: number | null;
  loading: boolean;
  lastError?: string;
}

interface SessionSnapshot {
  status: 'idle' | 'connecting' | 'active' | 'reconnecting' | 'error';
  activeGameId: string | null;
  activeGameName: string | null;
  activePresetId: string | null;
  discordUser?: string;
  pipeIndex: number;
  lastAckMs: number | null;
  details: string;
  state: string;
  partySize?: [number, number];
  timerMode: 'elapsed' | 'offset' | 'none';
  offsetMinutes: number;
  startTimestamp: number | null;
  rateLimitUntil: number | null;
  autoRotate: boolean;
  autoRotateMinutes: number;
  errorCode?: string;
  errorMessage?: string;
}

interface AppSettings {
  minimizeToTray: boolean;
  startWithWindows: boolean;
}

interface DiagnosticEvent {
  at: number;
  level: 'info' | 'warn' | 'error';
  message: string;
}

interface PresenceApi {
  getGames(includeHidden?: boolean): Promise<SavedGame[]>;
  addCatalogGame(game: CatalogGame): Promise<SavedGame>;
  addCustomGame(input: {
    name: string;
    clientId: string;
    iconUrl?: string | null;
    details?: string;
    state?: string;
  }): Promise<SavedGame>;
  updateGame(id: string, patch: Partial<Omit<SavedGame, 'id'>>): Promise<SavedGame>;
  removeGame(id: string): Promise<void>;
  addPreset(gameId: string, preset: Omit<ActivityPreset, 'id'>): Promise<SavedGame>;
  removePreset(gameId: string, presetId: string): Promise<SavedGame>;
  searchCatalog(query: string): Promise<CatalogGame[]>;
  getCatalogStatus(): Promise<CatalogStatus>;
  refreshCatalog(): Promise<{ status: CatalogStatus; resolvedCount: number }>;
  getSession(): Promise<SessionSnapshot>;
  turnOn(opts: {
    gameId: string;
    presetId?: string;
    details?: string;
    state?: string;
    partySize?: [number, number];
    timerMode?: 'elapsed' | 'offset' | 'none';
    offsetMinutes?: number;
    autoRotate?: boolean;
    autoRotateMinutes?: number;
  }): Promise<SessionSnapshot>;
  updateActivity(opts: {
    presetId?: string | null;
    details: string;
    state: string;
    partySize?: [number, number];
    timerMode?: 'elapsed' | 'offset' | 'none';
    offsetMinutes?: number;
    autoRotate?: boolean;
    autoRotateMinutes?: number;
  }): Promise<SessionSnapshot>;
  turnOff(): Promise<SessionSnapshot>;
  getSettings(): Promise<AppSettings>;
  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  getLogs(): Promise<DiagnosticEvent[]>;
  exportLibrary(): Promise<{ saved: boolean; path?: string }>;
  importLibrary(): Promise<{ imported: boolean; added: number; updated: number }>;
  onSessionChange(cb: (snapshot: SessionSnapshot) => void): () => void;
  onGamesUpdated(cb: () => void): () => void;
}

interface Window {
  presenceApi: PresenceApi;
}

(() => {
  const api = window.presenceApi;

  let games: SavedGame[] = [];
  let selectedGameId: string | null = null;
  let selectedPresetId: string | null = null;
  let session: SessionSnapshot = {
    status: 'idle',
    activeGameId: null,
    activeGameName: null,
    activePresetId: null,
    pipeIndex: -1,
    lastAckMs: null,
    details: '',
    state: '',
    timerMode: 'elapsed',
    offsetMinutes: 0,
    startTimestamp: null,
    rateLimitUntil: null,
    autoRotate: false,
    autoRotateMinutes: 3,
  };

  function el<T extends HTMLElement>(id: string): T {
    const node = document.getElementById(id);
    if (!node) throw new Error(`Missing DOM node #${id}`);
    return node as T;
  }

  // DOM References
  const gameListEl = el<HTMLDivElement>('game-list');
  const filterInput = el<HTMLInputElement>('input-filter-games');
  const showHiddenChk = el<HTMLInputElement>('chk-show-hidden');
  const sidebarStatusText = el<HTMLSpanElement>('sidebar-status-text');
  const catalogCountBadge = el<HTMLSpanElement>('catalog-count-badge');
  const btnRefreshCatalog = el<HTMLButtonElement>('btn-refresh-catalog');

  const emptySelection = el<HTMLDivElement>('empty-selection');
  const editorPanel = el<HTMLDivElement>('editor-panel');
  const heroIcon = el<HTMLImageElement>('hero-icon');
  const heroIconFallback = el<HTMLDivElement>('hero-icon-fallback');
  const heroTitle = el<HTMLHeadingElement>('hero-title');
  const heroSourceBadge = el<HTMLSpanElement>('hero-source-badge');
  const heroLiveBadge = el<HTMLSpanElement>('hero-live-badge');
  const heroAppId = el<HTMLSpanElement>('hero-app-id');
  const btnEditGame = el<HTMLButtonElement>('btn-edit-game');
  const btnPinGame = el<HTMLButtonElement>('btn-pin-game');
  const btnHideGame = el<HTMLButtonElement>('btn-hide-game');
  const btnDeleteGame = el<HTMLButtonElement>('btn-delete-game');
  const btnTogglePresence = el<HTMLButtonElement>('btn-toggle-presence');

  const alertBanner = el<HTMLDivElement>('alert-banner');
  const alertText = el<HTMLSpanElement>('alert-text');
  const presetChipsEl = el<HTMLDivElement>('preset-chips');
  const btnToggleNewPreset = el<HTMLButtonElement>('btn-toggle-new-preset');
  const newPresetRow = el<HTMLDivElement>('new-preset-row');
  const inputNewPresetLabel = el<HTMLInputElement>('input-new-preset-label');
  const btnSavePreset = el<HTMLButtonElement>('btn-save-preset');
  const btnCancelPreset = el<HTMLButtonElement>('btn-cancel-preset');

  const inputDetails = el<HTMLInputElement>('input-details');
  const inputState = el<HTMLInputElement>('input-state');
  const selectTimerMode = el<HTMLSelectElement>('select-timer-mode');
  const offsetField = el<HTMLDivElement>('offset-field');
  const inputOffsetMin = el<HTMLInputElement>('input-offset-min');
  const chkParty = el<HTMLInputElement>('chk-party');
  const partyInputs = el<HTMLDivElement>('party-inputs');
  const inputPartyCur = el<HTMLInputElement>('input-party-cur');
  const inputPartyMax = el<HTMLInputElement>('input-party-max');
  const chkAutoRotate = el<HTMLInputElement>('chk-auto-rotate');
  const inputRotateMin = el<HTMLInputElement>('input-rotate-min');
  const btnApplyLive = el<HTMLButtonElement>('btn-apply-live');
  const syncStatusHint = el<HTMLSpanElement>('sync-status-hint');

  // Preview + Diagnostics
  const previewArt = el<HTMLImageElement>('preview-art');
  const previewArtFallback = el<HTMLDivElement>('preview-art-fallback');
  const previewGameName = el<HTMLDivElement>('preview-game-name');
  const previewDetails = el<HTMLDivElement>('preview-details');
  const previewState = el<HTMLDivElement>('preview-state');
  const previewTimer = el<HTMLDivElement>('preview-timer');
  const previewImageWarn = el<HTMLDivElement>('preview-image-warn');

  const diagUser = el<HTMLElement>('diag-user');
  const diagPipe = el<HTMLElement>('diag-pipe');
  const diagAck = el<HTMLElement>('diag-ack');
  const diagLogs = el<HTMLDivElement>('diag-logs');
  const chkMinimizeTray = el<HTMLInputElement>('chk-minimize-tray');
  const chkStartWindows = el<HTMLInputElement>('chk-start-windows');
  const btnExportLib = el<HTMLButtonElement>('btn-export-lib');
  const btnImportLib = el<HTMLButtonElement>('btn-import-lib');

  // Add Modal
  const modalAdd = el<HTMLDivElement>('modal-add');
  const btnOpenAddModal = el<HTMLButtonElement>('btn-open-add-modal');
  const btnCloseAdd = el<HTMLButtonElement>('btn-close-add');
  const tabCatalog = el<HTMLButtonElement>('tab-catalog');
  const tabCustom = el<HTMLButtonElement>('tab-custom');
  const paneCatalog = el<HTMLDivElement>('pane-catalog');
  const paneCustom = el<HTMLDivElement>('pane-custom');
  const inputCatalogSearch = el<HTMLInputElement>('input-catalog-search');
  const catalogResultsEl = el<HTMLDivElement>('catalog-results');
  const customName = el<HTMLInputElement>('custom-name');
  const customClientId = el<HTMLInputElement>('custom-client-id');
  const customIconUrl = el<HTMLInputElement>('custom-icon-url');
  const customDetails = el<HTMLInputElement>('custom-details');
  const customState = el<HTMLInputElement>('custom-state');
  const customError = el<HTMLDivElement>('custom-error');
  const btnSaveCustomGame = el<HTMLButtonElement>('btn-save-custom-game');

  // Edit Modal
  const modalEdit = el<HTMLDivElement>('modal-edit');
  const btnCloseEdit = el<HTMLButtonElement>('btn-close-edit');
  const editName = el<HTMLInputElement>('edit-name');
  const editClientId = el<HTMLInputElement>('edit-client-id');
  const editIconUrl = el<HTMLInputElement>('edit-icon-url');
  const editError = el<HTMLDivElement>('edit-error');
  const btnSaveEdit = el<HTMLButtonElement>('btn-save-edit');

  function getSelectedGame(): SavedGame | undefined {
    return games.find((g) => g.id === selectedGameId);
  }

  function formatDuration(totalSec: number): string {
    const safe = Math.max(0, Math.floor(totalSec));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  function readPartySize(): [number, number] | undefined {
    if (!chkParty.checked) return undefined;
    const cur = Math.max(1, parseInt(inputPartyCur.value, 10) || 1);
    const max = Math.max(cur, parseInt(inputPartyMax.value, 10) || cur);
    return [cur, max];
  }

  function renderGameList(): void {
    const q = filterInput.value.trim().toLowerCase();
    const showHidden = showHiddenChk.checked;

    const visible = games.filter((g) => {
      if (!showHidden && !g.enabled) return false;
      if (q && !g.name.toLowerCase().includes(q)) return false;
      return true;
    });

    gameListEl.innerHTML = '';

    for (const g of visible) {
      const item = document.createElement('div');
      item.className = 'game-item';
      if (g.id === selectedGameId) item.classList.add('selected');
      if (!g.enabled) item.classList.add('is-hidden');

      const thumbWrap = document.createElement('div');
      thumbWrap.className = 'game-thumb-wrap';

      if (g.iconUrl) {
        const img = document.createElement('img');
        img.className = 'game-thumb';
        img.src = g.iconUrl;
        img.alt = '';
        img.onerror = () => {
          img.remove();
          const fb = document.createElement('div');
          fb.className = 'game-thumb-fallback';
          fb.textContent = g.name.charAt(0).toUpperCase();
          thumbWrap.prepend(fb);
        };
        thumbWrap.appendChild(img);
      } else {
        const fb = document.createElement('div');
        fb.className = 'game-thumb-fallback';
        fb.textContent = g.name.charAt(0).toUpperCase();
        thumbWrap.appendChild(fb);
      }

      if (session.activeGameId === g.id && session.status === 'active') {
        const dot = document.createElement('div');
        dot.className = 'active-dot';
        thumbWrap.appendChild(dot);
      }

      const info = document.createElement('div');
      info.className = 'game-item-info';

      const nameDiv = document.createElement('div');
      nameDiv.className = 'game-item-name';
      nameDiv.textContent = g.name;

      const subDiv = document.createElement('div');
      subDiv.className = 'game-item-sub';
      const parts: string[] = [];
      if (g.pinned) parts.push('Pinned');
      if (!g.enabled) parts.push('Hidden');
      if (!g.clientId) {
        const warn = document.createElement('span');
        warn.className = 'tag-warn';
        warn.textContent = 'Needs App ID';
        subDiv.appendChild(warn);
      } else {
        subDiv.textContent = parts.length > 0 ? parts.join(' · ') : `${g.presets.length} presets`;
      }

      info.append(nameDiv, subDiv);
      item.append(thumbWrap, info);

      item.addEventListener('click', () => {
        selectGame(g.id);
      });

      gameListEl.appendChild(item);
    }
  }

  function selectGame(gameId: string): void {
    selectedGameId = gameId;
    const game = getSelectedGame();
    if (!game) {
      emptySelection.classList.remove('hidden');
      editorPanel.classList.add('hidden');
      return;
    }

    emptySelection.classList.add('hidden');
    editorPanel.classList.remove('hidden');

    const isActiveGame = session.activeGameId === game.id;
    const preset = isActiveGame
      ? game.presets.find((p) => p.id === session.activePresetId) ?? game.presets[0]
      : game.presets[0];

    selectedPresetId = preset?.id ?? null;

    inputDetails.value = isActiveGame ? session.details : (preset?.details ?? '');
    inputState.value = isActiveGame ? session.state : (preset?.state ?? '');

    const party = isActiveGame ? session.partySize : preset?.partySize;
    chkParty.checked = Boolean(party);
    partyInputs.classList.toggle('disabled', !chkParty.checked);
    if (party) {
      inputPartyCur.value = String(party[0]);
      inputPartyMax.value = String(party[1]);
    }

    selectTimerMode.value = isActiveGame ? session.timerMode : 'elapsed';
    offsetField.classList.toggle('hidden', selectTimerMode.value !== 'offset');
    if (isActiveGame && session.offsetMinutes > 0) {
      inputOffsetMin.value = String(session.offsetMinutes);
    }

    chkAutoRotate.checked = isActiveGame ? session.autoRotate : false;
    inputRotateMin.value = String(isActiveGame ? session.autoRotateMinutes : 3);

    renderSelectedGameHeader();
    renderPresets();
    renderGameList();
    renderPreview();
  }

  function renderSelectedGameHeader(): void {
    const game = getSelectedGame();
    if (!game) return;

    heroTitle.textContent = game.name;
    heroSourceBadge.textContent = game.source === 'catalog' ? 'Official Catalog' : 'Custom App ID';
    heroAppId.textContent = game.clientId ? `App ID: ${game.clientId}` : 'App ID: Not set';
    btnPinGame.textContent = game.pinned ? 'Unpin' : 'Pin';
    btnHideGame.textContent = game.enabled ? 'Hide' : 'Unhide';

    if (game.iconUrl) {
      heroIcon.src = game.iconUrl;
      heroIcon.classList.remove('hidden');
      heroIconFallback.classList.add('hidden');
      heroIcon.onerror = () => {
        heroIcon.classList.add('hidden');
        heroIconFallback.classList.remove('hidden');
        heroIconFallback.textContent = game.name.charAt(0).toUpperCase();
      };
    } else {
      heroIcon.classList.add('hidden');
      heroIconFallback.classList.remove('hidden');
      heroIconFallback.textContent = game.name.charAt(0).toUpperCase();
    }

    const isThisActive = session.activeGameId === game.id && (session.status === 'active' || session.status === 'reconnecting' || session.status === 'connecting');
    heroLiveBadge.classList.toggle('hidden', !(session.activeGameId === game.id && session.status === 'active'));

    btnTogglePresence.classList.toggle('stop', isThisActive);
    if (isThisActive) {
      btnTogglePresence.textContent = 'Turn Off Presence';
    } else if (session.activeGameId && session.status === 'active') {
      btnTogglePresence.textContent = `Switch to ${game.name}`;
    } else {
      btnTogglePresence.textContent = 'Turn On Discord Presence';
    }

    btnApplyLive.disabled = !(session.activeGameId === game.id && session.status === 'active');
  }

  function renderPresets(): void {
    const game = getSelectedGame();
    if (!game) return;

    presetChipsEl.innerHTML = '';
    for (const p of game.presets) {
      const chip = document.createElement('div');
      chip.className = 'preset-chip';
      if (p.id === selectedPresetId) chip.classList.add('active');

      const labelSpan = document.createElement('span');
      labelSpan.textContent = p.label;
      chip.appendChild(labelSpan);

      if (game.presets.length > 1) {
        const del = document.createElement('span');
        del.className = 'chip-del';
        del.textContent = '×';
        del.title = 'Delete preset';
        del.addEventListener('click', async (e) => {
          e.stopPropagation();
          await api.removePreset(game.id, p.id);
          await reloadGames();
        });
        chip.appendChild(del);
      }

      chip.addEventListener('click', async () => {
        selectedPresetId = p.id;
        inputDetails.value = p.details;
        inputState.value = p.state;
        chkParty.checked = Boolean(p.partySize);
        partyInputs.classList.toggle('disabled', !chkParty.checked);
        if (p.partySize) {
          inputPartyCur.value = String(p.partySize[0]);
          inputPartyMax.value = String(p.partySize[1]);
        }
        renderPresets();
        renderPreview();

        if (session.activeGameId === game.id && session.status === 'active') {
          await applyLiveUpdate();
        }
      });

      presetChipsEl.appendChild(chip);
    }
  }

  function renderPreview(): void {
    const game = getSelectedGame();
    if (!game) return;

    previewGameName.textContent = game.name;
    previewDetails.textContent = inputDetails.value.trim() || ' ';
    previewDetails.classList.toggle('hidden', !inputDetails.value.trim());

    const party = readPartySize();
    const stateText = inputState.value.trim();
    const partySuffix = party ? ` (${party[0]} of ${party[1]})` : '';
    previewState.textContent = `${stateText}${partySuffix}`.trim();
    previewState.classList.toggle('hidden', !previewState.textContent);

    previewImageWarn.classList.add('hidden');
    if (game.iconUrl) {
      previewArt.src = game.iconUrl;
      previewArt.classList.remove('hidden');
      previewArtFallback.classList.add('hidden');
      previewArt.onerror = () => {
        previewArt.classList.add('hidden');
        previewArtFallback.classList.remove('hidden');
        previewArtFallback.textContent = game.name.charAt(0).toUpperCase();
        previewImageWarn.classList.remove('hidden');
      };
    } else {
      previewArt.classList.add('hidden');
      previewArtFallback.classList.remove('hidden');
      previewArtFallback.textContent = game.name.charAt(0).toUpperCase();
    }

    renderPreviewTimer();
  }

  function renderPreviewTimer(): void {
    const game = getSelectedGame();
    const mode = selectTimerMode.value as 'elapsed' | 'offset' | 'none';

    if (mode === 'none') {
      previewTimer.classList.add('hidden');
      return;
    }

    previewTimer.classList.remove('hidden');
    if (game && session.activeGameId === game.id && session.startTimestamp) {
      const elapsedSec = Math.floor(Date.now() / 1000) - session.startTimestamp;
      previewTimer.textContent = `${formatDuration(elapsedSec)} elapsed`;
    } else if (mode === 'offset') {
      const mins = Math.max(1, parseInt(inputOffsetMin.value, 10) || 1);
      previewTimer.textContent = `${formatDuration(mins * 60)} elapsed`;
    } else {
      previewTimer.textContent = '00:00 elapsed';
    }
  }

  function renderSessionStatus(): void {
    // Sidebar sub-status
    if (session.status === 'active' && session.activeGameName) {
      sidebarStatusText.textContent = `Playing ${session.activeGameName}`;
    } else if (session.status === 'connecting') {
      sidebarStatusText.textContent = 'Connecting to Discord...';
    } else if (session.status === 'reconnecting') {
      sidebarStatusText.textContent = 'Reconnecting...';
    } else if (session.status === 'error') {
      sidebarStatusText.textContent = 'Connection error';
    } else {
      sidebarStatusText.textContent = 'Idle';
    }

    // Banner
    alertBanner.classList.remove('hidden', 'warn', 'ok');
    if (session.status === 'error' && session.errorMessage) {
      alertText.textContent = session.errorMessage;
    } else if (session.status === 'reconnecting') {
      alertBanner.classList.add('warn');
      alertText.textContent = session.errorMessage || 'Reconnecting to Discord Desktop...';
    } else if (session.status === 'active') {
      alertBanner.classList.add('ok');
      alertText.textContent = `Connected to Discord (${session.discordUser || 'Desktop'}) — showing "Playing ${session.activeGameName}".`;
    } else {
      alertBanner.classList.add('hidden');
    }

    // Rate limit hint
    if (session.rateLimitUntil && session.rateLimitUntil > Date.now()) {
      const secs = Math.ceil((session.rateLimitUntil - Date.now()) / 1000);
      syncStatusHint.textContent = `Queued for Discord rate limit — syncing in ${secs}s...`;
    } else if (session.status === 'active') {
      syncStatusHint.textContent = 'Synced with Discord Desktop';
    } else {
      syncStatusHint.textContent = 'Turn on presence to publish to Discord';
    }

    // Diagnostics
    diagUser.textContent = session.discordUser || '—';
    diagPipe.textContent = session.pipeIndex >= 0 ? `discord-ipc-${session.pipeIndex}` : 'Disconnected';
    diagAck.textContent = session.lastAckMs !== null ? `${session.lastAckMs} ms` : '—';

    renderSelectedGameHeader();
    renderGameList();
    renderPreviewTimer();
    refreshLogs().catch(() => {});
  }

  async function refreshLogs(): Promise<void> {
    const logs = await api.getLogs();
    diagLogs.innerHTML = '';
    if (logs.length === 0) {
      diagLogs.textContent = 'No IPC events yet.';
      return;
    }
    for (const entry of logs.slice(0, 12)) {
      const row = document.createElement('div');
      if (entry.level === 'error') row.className = 'log-error';
      if (entry.level === 'warn') row.className = 'log-warn';
      const time = new Date(entry.at).toLocaleTimeString();
      row.textContent = `[${time}] ${entry.message}`;
      diagLogs.appendChild(row);
    }
  }

  async function refreshCatalogStatusLabel(): Promise<void> {
    const status = await api.getCatalogStatus();
    if (status.loading) {
      catalogCountBadge.textContent = 'Updating Discord catalog...';
    } else if (status.totalGames > 0) {
      catalogCountBadge.textContent = `${status.totalGames.toLocaleString()} Discord games cached`;
    } else if (status.lastError) {
      catalogCountBadge.textContent = 'Offline (Custom IDs ready)';
    } else {
      catalogCountBadge.textContent = 'Catalog loading...';
    }
  }

  async function reloadGames(selectIdAfter?: string): Promise<void> {
    games = await api.getGames(true);
    if (selectIdAfter) {
      selectedGameId = selectIdAfter;
    } else if (!selectedGameId || !games.some((g) => g.id === selectedGameId)) {
      selectedGameId = games[0]?.id ?? null;
    }
    renderGameList();
    if (selectedGameId) {
      selectGame(selectedGameId);
    } else {
      emptySelection.classList.remove('hidden');
      editorPanel.classList.add('hidden');
    }
  }

  async function applyLiveUpdate(): Promise<void> {
    session = await api.updateActivity({
      presetId: selectedPresetId,
      details: inputDetails.value,
      state: inputState.value,
      partySize: readPartySize(),
      timerMode: selectTimerMode.value as 'elapsed' | 'offset' | 'none',
      offsetMinutes: parseInt(inputOffsetMin.value, 10) || 0,
      autoRotate: chkAutoRotate.checked,
      autoRotateMinutes: parseInt(inputRotateMin.value, 10) || 3,
    });
    renderSessionStatus();
  }

  // Event Listeners
  filterInput.addEventListener('input', () => renderGameList());
  showHiddenChk.addEventListener('change', () => renderGameList());

  inputDetails.addEventListener('input', () => renderPreview());
  inputState.addEventListener('input', () => renderPreview());
  inputOffsetMin.addEventListener('input', () => renderPreview());
  inputPartyCur.addEventListener('input', () => renderPreview());
  inputPartyMax.addEventListener('input', () => renderPreview());

  selectTimerMode.addEventListener('change', () => {
    offsetField.classList.toggle('hidden', selectTimerMode.value !== 'offset');
    renderPreview();
  });

  chkParty.addEventListener('change', () => {
    partyInputs.classList.toggle('disabled', !chkParty.checked);
    renderPreview();
  });

  btnTogglePresence.addEventListener('click', async () => {
    const game = getSelectedGame();
    if (!game) return;

    const isThisActive =
      session.activeGameId === game.id &&
      (session.status === 'active' || session.status === 'reconnecting' || session.status === 'connecting');

    try {
      if (isThisActive) {
        session = await api.turnOff();
      } else {
        session = await api.turnOn({
          gameId: game.id,
          presetId: selectedPresetId ?? undefined,
          details: inputDetails.value,
          state: inputState.value,
          partySize: readPartySize(),
          timerMode: selectTimerMode.value as 'elapsed' | 'offset' | 'none',
          offsetMinutes: parseInt(inputOffsetMin.value, 10) || 0,
          autoRotate: chkAutoRotate.checked,
          autoRotateMinutes: parseInt(inputRotateMin.value, 10) || 3,
        });
      }
    } catch {
      session = await api.getSession();
    }
    renderSessionStatus();
  });

  btnApplyLive.addEventListener('click', () => {
    applyLiveUpdate().catch(() => {});
  });

  btnPinGame.addEventListener('click', async () => {
    const game = getSelectedGame();
    if (!game) return;
    await api.updateGame(game.id, { pinned: !game.pinned });
    await reloadGames(game.id);
  });

  btnHideGame.addEventListener('click', async () => {
    const game = getSelectedGame();
    if (!game) return;
    await api.updateGame(game.id, { enabled: !game.enabled });
    await reloadGames(game.id);
  });

  btnDeleteGame.addEventListener('click', async () => {
    const game = getSelectedGame();
    if (!game) return;
    if (!confirm(`Remove "${game.name}" from your launcher?`)) return;
    await api.removeGame(game.id);
    await reloadGames();
  });

  // Presets creation
  btnToggleNewPreset.addEventListener('click', () => {
    newPresetRow.classList.toggle('hidden');
    inputNewPresetLabel.value = '';
    inputNewPresetLabel.focus();
  });

  btnCancelPreset.addEventListener('click', () => {
    newPresetRow.classList.add('hidden');
  });

  btnSavePreset.addEventListener('click', async () => {
    const game = getSelectedGame();
    const label = inputNewPresetLabel.value.trim();
    if (!game || !label) return;
    await api.addPreset(game.id, {
      label,
      details: inputDetails.value.trim(),
      state: inputState.value.trim(),
      partySize: readPartySize(),
    });
    newPresetRow.classList.add('hidden');
    await reloadGames(game.id);
  });

  // Catalog refresh
  btnRefreshCatalog.addEventListener('click', async () => {
    catalogCountBadge.textContent = 'Refreshing catalog...';
    try {
      await api.refreshCatalog();
      await reloadGames(selectedGameId ?? undefined);
    } catch {
      // Status badge will show error
    }
    await refreshCatalogStatusLabel();
  });

  // Settings & import/export
  chkMinimizeTray.addEventListener('change', () => {
    api.updateSettings({ minimizeToTray: chkMinimizeTray.checked });
  });

  chkStartWindows.addEventListener('change', () => {
    api.updateSettings({ startWithWindows: chkStartWindows.checked });
  });

  btnExportLib.addEventListener('click', () => {
    api.exportLibrary();
  });

  btnImportLib.addEventListener('click', async () => {
    const res = await api.importLibrary();
    if (res.imported) {
      await reloadGames();
    }
  });

  // ADD GAME MODAL
  let searchDebounce: number | null = null;

  async function renderCatalogResults(query: string): Promise<void> {
    const results = await api.searchCatalog(query);
    catalogResultsEl.innerHTML = '';

    if (results.length === 0) {
      catalogResultsEl.innerHTML =
        '<div class="helper-text">No matches found. Try a different spelling, refresh the catalog, or use the <strong>Custom App ID</strong> tab.</div>';
      return;
    }

    for (const item of results) {
      const row = document.createElement('div');
      row.className = 'catalog-row';

      const left = document.createElement('div');
      left.className = 'catalog-row-left';

      if (item.iconUrl) {
        const img = document.createElement('img');
        img.className = 'game-thumb';
        img.src = item.iconUrl;
        img.alt = '';
        left.appendChild(img);
      } else {
        const fb = document.createElement('div');
        fb.className = 'game-thumb-fallback';
        fb.textContent = item.name.charAt(0).toUpperCase();
        left.appendChild(fb);
      }

      const txt = document.createElement('div');
      const nameDiv = document.createElement('div');
      nameDiv.className = 'catalog-row-name';
      nameDiv.textContent = item.name;
      const idDiv = document.createElement('div');
      idDiv.className = 'mono-muted';
      idDiv.textContent = item.id;
      txt.append(nameDiv, idDiv);
      left.appendChild(txt);

      const alreadyAdded = games.some((g) => g.clientId === item.id && g.enabled);
      const addBtn = document.createElement('button');
      addBtn.className = alreadyAdded ? 'btn btn-ghost btn-sm' : 'btn btn-primary btn-sm';
      addBtn.textContent = alreadyAdded ? 'Added' : 'Add';
      addBtn.disabled = alreadyAdded;
      addBtn.addEventListener('click', async () => {
        const saved = await api.addCatalogGame(item);
        modalAdd.classList.add('hidden');
        await reloadGames(saved.id);
      });

      row.append(left, addBtn);
      catalogResultsEl.appendChild(row);
    }
  }

  btnOpenAddModal.addEventListener('click', () => {
    modalAdd.classList.remove('hidden');
    customError.classList.add('hidden');
    inputCatalogSearch.value = '';
    inputCatalogSearch.focus();
    renderCatalogResults('').catch(() => {});
  });

  btnCloseAdd.addEventListener('click', () => modalAdd.classList.add('hidden'));
  modalAdd.addEventListener('click', (e) => {
    if (e.target === modalAdd) modalAdd.classList.add('hidden');
  });

  tabCatalog.addEventListener('click', () => {
    tabCatalog.classList.add('active');
    tabCustom.classList.remove('active');
    paneCatalog.classList.remove('hidden');
    paneCustom.classList.add('hidden');
    inputCatalogSearch.focus();
  });

  tabCustom.addEventListener('click', () => {
    tabCustom.classList.add('active');
    tabCatalog.classList.remove('active');
    paneCustom.classList.remove('hidden');
    paneCatalog.classList.add('hidden');
    customName.focus();
  });

  inputCatalogSearch.addEventListener('input', () => {
    if (searchDebounce) window.clearTimeout(searchDebounce);
    searchDebounce = window.setTimeout(() => {
      renderCatalogResults(inputCatalogSearch.value).catch(() => {});
    }, 120);
  });

  btnSaveCustomGame.addEventListener('click', async () => {
    customError.classList.add('hidden');
    const name = customName.value.trim();
    const clientId = customClientId.value.trim();

    if (!name) {
      customError.textContent = 'Enter a game name.';
      customError.classList.remove('hidden');
      return;
    }
    if (!/^\d{17,20}$/.test(clientId)) {
      customError.textContent = 'Application ID must be 17 to 20 digits from the Discord Developer Portal.';
      customError.classList.remove('hidden');
      return;
    }

    try {
      const saved = await api.addCustomGame({
        name,
        clientId,
        iconUrl: customIconUrl.value.trim() || null,
        details: customDetails.value.trim() || 'In Game',
        state: customState.value.trim() || 'Playing',
      });
      customName.value = '';
      customClientId.value = '';
      customIconUrl.value = '';
      modalAdd.classList.add('hidden');
      await reloadGames(saved.id);
    } catch (err) {
      customError.textContent = err instanceof Error ? err.message : 'Failed to save custom game.';
      customError.classList.remove('hidden');
    }
  });

  // EDIT GAME MODAL
  btnEditGame.addEventListener('click', () => {
    const game = getSelectedGame();
    if (!game) return;
    editName.value = game.name;
    editClientId.value = game.clientId;
    editIconUrl.value = game.iconUrl ?? '';
    editError.classList.add('hidden');
    modalEdit.classList.remove('hidden');
  });

  btnCloseEdit.addEventListener('click', () => modalEdit.classList.add('hidden'));
  modalEdit.addEventListener('click', (e) => {
    if (e.target === modalEdit) modalEdit.classList.add('hidden');
  });

  btnSaveEdit.addEventListener('click', async () => {
    const game = getSelectedGame();
    if (!game) return;
    editError.classList.add('hidden');

    const name = editName.value.trim();
    const clientId = editClientId.value.trim();
    if (!name) {
      editError.textContent = 'Display name cannot be empty.';
      editError.classList.remove('hidden');
      return;
    }
    if (clientId && !/^\d{17,20}$/.test(clientId)) {
      editError.textContent = 'Application ID must be 17 to 20 digits.';
      editError.classList.remove('hidden');
      return;
    }

    try {
      await api.updateGame(game.id, {
        name,
        clientId,
        iconUrl: editIconUrl.value.trim() || null,
      });
      modalEdit.classList.add('hidden');
      await reloadGames(game.id);
    } catch (err) {
      editError.textContent = err instanceof Error ? err.message : 'Could not save changes.';
      editError.classList.remove('hidden');
    }
  });

  // Live ticks for elapsed timer & rate-limit countdown
  window.setInterval(() => {
    renderPreviewTimer();
    if (session.rateLimitUntil && session.rateLimitUntil > Date.now()) {
      const secs = Math.ceil((session.rateLimitUntil - Date.now()) / 1000);
      syncStatusHint.textContent = `Queued for Discord rate limit — syncing in ${secs}s...`;
    }
  }, 1000);

  // Main process event subscriptions
  api.onSessionChange((next) => {
    session = next;
    renderSessionStatus();
  });

  api.onGamesUpdated(() => {
    reloadGames(selectedGameId ?? undefined).catch(() => {});
    refreshCatalogStatusLabel().catch(() => {});
  });

  // Initial bootstrap
  async function init(): Promise<void> {
    const [settings, currentSession] = await Promise.all([
      api.getSettings(),
      api.getSession(),
    ]);
    chkMinimizeTray.checked = settings.minimizeToTray;
    chkStartWindows.checked = settings.startWithWindows;
    session = currentSession;

    await reloadGames();
    renderSessionStatus();
    await refreshCatalogStatusLabel();

    // Poll catalog status briefly on first launch while background download completes
    window.setTimeout(() => {
      refreshCatalogStatusLabel().catch(() => {});
      reloadGames(selectedGameId ?? undefined).catch(() => {});
    }, 3500);
  }

  init().catch(console.error);
})();
