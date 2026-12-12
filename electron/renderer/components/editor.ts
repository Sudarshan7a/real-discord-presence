import type { RendererStore } from '../state/store';
import type { ActivityType, PresenceButton, StatusDisplayType, TimerMode } from '../types';
import { ICONS, makeIcon, renderIconButtonContent } from '../utils/icons';
import { animateStageEnter, enableAutoAnimate } from '../utils/motion';

export function mountEditor(
  store: RendererStore,
  callbacks: { onOpenEditModal: () => void }
): void {
  const emptyEl = document.getElementById('empty-selection') as HTMLElement;
  const panelEl = document.getElementById('editor-panel') as HTMLElement;
  const heroAmbient = document.getElementById('hero-ambient-bg') as HTMLElement;
  const heroIcon = document.getElementById('hero-icon') as HTMLImageElement;
  const heroFallback = document.getElementById('hero-icon-fallback') as HTMLElement;
  const heroTitle = document.getElementById('hero-title') as HTMLElement;
  const heroRegion = document.getElementById('hero-region-badge') as HTMLElement;
  const heroSource = document.getElementById('hero-source-badge') as HTMLElement;
  const heroLive = document.getElementById('hero-live-badge') as HTMLElement;
  const heroAppId = document.getElementById('hero-app-id') as HTMLElement;

  const editBtn = document.getElementById('btn-edit-game') as HTMLButtonElement;
  const pinBtn = document.getElementById('btn-pin-game') as HTMLButtonElement;
  const hideBtn = document.getElementById('btn-hide-game') as HTMLButtonElement;
  const deleteBtn = document.getElementById('btn-delete-game') as HTMLButtonElement;
  const toggleBtn = document.getElementById('btn-toggle-presence') as HTMLButtonElement;
  const afkBtn = document.getElementById('btn-toggle-afk') as HTMLButtonElement;
  const alertBanner = document.getElementById('alert-banner') as HTMLElement;
  const alertText = document.getElementById('alert-text') as HTMLElement;
  const resumeBtn = document.getElementById('btn-resume-now') as HTMLButtonElement;

  const presetChips = document.getElementById('preset-chips') as HTMLElement;
  const toggleNewPresetBtn = document.getElementById('btn-toggle-new-preset') as HTMLButtonElement;
  const newPresetRow = document.getElementById('new-preset-row') as HTMLElement;
  const newPresetInput = document.getElementById('input-new-preset-label') as HTMLInputElement;
  const savePresetBtn = document.getElementById('btn-save-preset') as HTMLButtonElement;
  const cancelPresetBtn = document.getElementById('btn-cancel-preset') as HTMLButtonElement;

  const detailsInput = document.getElementById('input-details') as HTMLInputElement;
  const stateInput = document.getElementById('input-state') as HTMLInputElement;
  const detailsCounter = document.getElementById('count-details') as HTMLElement;
  const stateCounter = document.getElementById('count-state') as HTMLElement;
  const syncHint = document.getElementById('sync-status-hint') as HTMLElement;

  const timerSelect = document.getElementById('select-timer-mode') as HTMLSelectElement;
  const offsetWrap = document.getElementById('offset-field') as HTMLElement;
  const offsetInput = document.getElementById('input-offset-min') as HTMLInputElement;
  const countdownWrap = document.getElementById('countdown-field') as HTMLElement;
  const countdownInput = document.getElementById('input-countdown-min') as HTMLInputElement;
  const partyChk = document.getElementById('chk-party') as HTMLInputElement;
  const partyInputs = document.getElementById('party-inputs') as HTMLElement;
  const partyCur = document.getElementById('input-party-cur') as HTMLInputElement;
  const partyMax = document.getElementById('input-party-max') as HTMLInputElement;
  const autoRotateChk = document.getElementById('chk-auto-rotate') as HTMLInputElement;
  const rotateMinInput = document.getElementById('input-rotate-min') as HTMLInputElement;
  const applyBtn = document.getElementById('btn-apply-live') as HTMLButtonElement;
  const cooldownBar = document.getElementById('btn-apply-cooldown-bar') as HTMLElement;

  const activityTypeSel = document.getElementById('select-activity-type') as HTMLSelectElement;
  const statusDisplaySel = document.getElementById('select-status-display') as HTMLSelectElement;
  const smallBadgeSel = document.getElementById('select-small-badge') as HTMLSelectElement;
  const smallImageInput = document.getElementById('input-small-image') as HTMLInputElement;
  const smallTextInput = document.getElementById('input-small-text') as HTMLInputElement;
  const detailsUrlInput = document.getElementById('input-details-url') as HTMLInputElement;
  const stateUrlInput = document.getElementById('input-state-url') as HTMLInputElement;
  const largeUrlInput = document.getElementById('input-large-url') as HTMLInputElement;
  const smallUrlInput = document.getElementById('input-small-url') as HTMLInputElement;
  const btn1Label = document.getElementById('input-btn1-label') as HTMLInputElement;
  const btn1Url = document.getElementById('input-btn1-url') as HTMLInputElement;
  const btn2Label = document.getElementById('input-btn2-label') as HTMLInputElement;
  const btn2Url = document.getElementById('input-btn2-url') as HTMLInputElement;
  const btnHintCaption = document.getElementById('buttons-self-caption') as HTMLElement;

  renderIconButtonContent(editBtn, ICONS.Pencil, 'Edit', 12);
  renderIconButtonContent(deleteBtn, ICONS.Trash2, 'Remove', 12);
  renderIconButtonContent(toggleNewPresetBtn, ICONS.Plus, 'Save Preset', 13);
  enableAutoAnimate(presetChips, 160);

  let lastSelectedId: string | null = null;
  let cooldownRaf: number | null = null;

  editBtn.addEventListener('click', callbacks.onOpenEditModal);
  pinBtn.addEventListener('click', async () => {
    const game = store.getSelectedGame();
    if (game) await window.presenceApi.updateGame(game.id, { pinned: !game.pinned });
  });
  hideBtn.addEventListener('click', async () => {
    const game = store.getSelectedGame();
    if (game) await window.presenceApi.updateGame(game.id, { enabled: !game.enabled });
  });
  deleteBtn.addEventListener('click', async () => {
    const game = store.getSelectedGame();
    if (game) await window.presenceApi.removeGame(game.id);
  });

  function collectButtons(): PresenceButton[] {
    const list: PresenceButton[] = [];
    if (btn1Label.value.trim() && btn1Url.value.trim()) {
      list.push({ label: btn1Label.value.trim(), url: btn1Url.value.trim() });
    }
    if (btn2Label.value.trim() && btn2Url.value.trim()) {
      list.push({ label: btn2Label.value.trim(), url: btn2Url.value.trim() });
    }
    return list;
  }

  function updateCounters(): void {
    detailsCounter.textContent = `${detailsInput.value.length}/128`;
    stateCounter.textContent = `${stateInput.value.length}/128`;
  }

  function syncInputsToDraft(): void {
    updateCounters();
    const buttons = collectButtons();
    btnHintCaption.classList.toggle('hidden', buttons.length === 0);
    store.updateDraft({
      activityType: Number(activityTypeSel.value) as ActivityType,
      statusDisplayType: Number(statusDisplaySel.value) as StatusDisplayType,
      details: detailsInput.value,
      detailsUrl: detailsUrlInput.value,
      state: stateInput.value,
      stateUrl: stateUrlInput.value,
      largeUrl: largeUrlInput.value,
      smallImage: smallImageInput.value,
      smallText: smallTextInput.value,
      smallUrl: smallUrlInput.value,
      timerMode: timerSelect.value as TimerMode,
      offsetMinutes: Number(offsetInput.value) || 0,
      countdownMinutes: Number(countdownInput.value) || 25,
      partyEnabled: partyChk.checked,
      partyCur: Number(partyCur.value) || 1,
      partyMax: Number(partyMax.value) || 4,
      autoRotate: autoRotateChk.checked,
      autoRotateMinutes: Number(rotateMinInput.value) || 3,
      buttons,
    });
  }

  for (const el of [
    detailsInput, stateInput, offsetInput, countdownInput, partyCur, partyMax,
    rotateMinInput, smallImageInput, smallTextInput, detailsUrlInput, stateUrlInput,
    largeUrlInput, smallUrlInput, btn1Label, btn1Url, btn2Label, btn2Url,
  ]) {
    el.addEventListener('input', syncInputsToDraft);
  }

  for (const el of [timerSelect, partyChk, autoRotateChk, activityTypeSel, statusDisplaySel]) {
    el.addEventListener('change', () => {
      syncInputsToDraft();
      renderTimerVisibility();
    });
  }

  smallBadgeSel.addEventListener('change', () => {
    const preset = store.smallBadges.find((b) => b.id === smallBadgeSel.value);
    if (preset) {
      smallImageInput.value = preset.imageUrl;
      smallTextInput.value = preset.smallText;
      syncInputsToDraft();
    }
  });

  function buildPayloadOpts() {
    const d = store.draft;
    return {
      presetId: d.presetId ?? undefined,
      activityType: d.activityType,
      statusDisplayType: d.statusDisplayType,
      details: d.details,
      detailsUrl: d.detailsUrl || undefined,
      state: d.state,
      stateUrl: d.stateUrl || undefined,
      largeUrl: d.largeUrl || undefined,
      smallImage: d.smallImage || undefined,
      smallText: d.smallText || undefined,
      smallUrl: d.smallUrl || undefined,
      partySize: d.partyEnabled ? ([d.partyCur, d.partyMax] as [number, number]) : undefined,
      buttons: d.buttons.length > 0 ? d.buttons : undefined,
      timerMode: d.timerMode,
      offsetMinutes: d.offsetMinutes,
      countdownMinutes: d.countdownMinutes,
      autoRotate: d.autoRotate,
      autoRotateMinutes: d.autoRotateMinutes,
    };
  }

  toggleBtn.addEventListener('click', async () => {
    const game = store.getSelectedGame();
    if (!game) return;
    const isThisActive = store.session?.activeGameId === game.id && store.session.status !== 'idle';
    if (isThisActive) await window.presenceApi.turnOff();
    else await window.presenceApi.turnOn({ gameId: game.id, ...buildPayloadOpts() });
  });

  afkBtn.addEventListener('click', () => void window.presenceApi.toggleAfk());
  resumeBtn.addEventListener('click', () => void window.presenceApi.resumePresence());

  applyBtn.addEventListener('click', async () => {
    const game = store.getSelectedGame();
    if (!game) return;
    if (store.session?.activeGameId === game.id && store.session.status !== 'idle') {
      await window.presenceApi.updateActivity(buildPayloadOpts());
    } else {
      await window.presenceApi.turnOn({ gameId: game.id, ...buildPayloadOpts() });
    }
  });

  toggleNewPresetBtn.addEventListener('click', () => {
    newPresetRow.classList.toggle('hidden');
    newPresetInput.focus();
  });
  cancelPresetBtn.addEventListener('click', () => {
    newPresetRow.classList.add('hidden');
    newPresetInput.value = '';
  });
  savePresetBtn.addEventListener('click', async () => {
    const game = store.getSelectedGame();
    const label = newPresetInput.value.trim();
    if (!game || !label) return;
    const d = store.draft;
    await window.presenceApi.addPreset(game.id, {
      label,
      activityType: d.activityType,
      statusDisplayType: d.statusDisplayType,
      details: d.details,
      detailsUrl: d.detailsUrl || undefined,
      state: d.state,
      stateUrl: d.stateUrl || undefined,
      smallImage: d.smallImage || undefined,
      smallText: d.smallText || undefined,
      smallUrl: d.smallUrl || undefined,
      partySize: d.partyEnabled ? [d.partyCur, d.partyMax] : undefined,
    });
    newPresetInput.value = '';
    newPresetRow.classList.add('hidden');
  });

  function renderTimerVisibility(): void {
    offsetWrap.classList.toggle('hidden', timerSelect.value !== 'offset');
    countdownWrap.classList.toggle('hidden', timerSelect.value !== 'countdown' && timerSelect.value !== 'progress');
    partyInputs.classList.toggle('disabled', !partyChk.checked);
  }

  function renderCooldown(): void {
    if (cooldownRaf !== null) {
      cancelAnimationFrame(cooldownRaf);
      cooldownRaf = null;
    }
    const until = store.session?.rateLimitUntil;
    if (!until || until <= Date.now()) {
      cooldownBar.classList.add('hidden');
      syncHint.textContent = store.session?.status === 'active' ? 'Live' : 'Ready';
      return;
    }

    const total = Math.max(1000, until - Date.now());
    cooldownBar.classList.remove('hidden');

    const tick = () => {
      const rem = until - Date.now();
      if (rem <= 0) {
        cooldownBar.classList.add('hidden');
        syncHint.textContent = 'Synced';
        return;
      }
      const ratio = Math.max(0, Math.min(1, rem / total));
      cooldownBar.style.transform = `scaleX(${ratio})`;
      syncHint.textContent = `Syncing in ${Math.ceil(rem / 1000)}s`;
      cooldownRaf = requestAnimationFrame(tick);
    };
    cooldownRaf = requestAnimationFrame(tick);
  }

  function renderBadgesDropdown(): void {
    const cur = smallBadgeSel.value;
    smallBadgeSel.textContent = '';
    const blank = document.createElement('option');
    blank.value = '';
    blank.textContent = 'Choose preset badge...';
    smallBadgeSel.appendChild(blank);
    for (const b of store.smallBadges) {
      const opt = document.createElement('option');
      opt.value = b.id;
      opt.textContent = `${b.label} (${b.category})`;
      smallBadgeSel.appendChild(opt);
    }
    smallBadgeSel.value = cur;
  }

  function renderAll(): void {
    const game = store.getSelectedGame();
    emptyEl.classList.toggle('hidden', Boolean(game));
    panelEl.classList.toggle('hidden', !game);
    if (!game) return;

    if (lastSelectedId !== game.id) {
      lastSelectedId = game.id;
      animateStageEnter(panelEl);
    }

    heroTitle.textContent = game.name;
    heroSource.textContent = game.source === 'catalog' ? 'Catalog' : 'Custom';
    heroRegion.textContent = game.regionTag ?? '';
    heroRegion.classList.toggle('hidden', !game.regionTag);
    heroAppId.textContent = game.clientId ? `App ID: ${game.clientId}` : 'App ID: Not Set';
    heroFallback.textContent = game.name.slice(0, 1).toUpperCase();
    renderIconButtonContent(pinBtn, ICONS.Pin, game.pinned ? 'Unpin' : 'Pin', 12);
    renderIconButtonContent(hideBtn, game.enabled ? ICONS.EyeOff : ICONS.Eye, game.enabled ? 'Hide' : 'Unhide', 12);

    if (game.iconUrl && (game.iconUrl.startsWith('https://') || game.iconUrl.startsWith('data:'))) {
      heroIcon.src = game.iconUrl;
      heroIcon.classList.remove('hidden');
      heroFallback.classList.add('hidden');
      heroAmbient.style.backgroundImage = `url("${game.iconUrl}")`;
    } else {
      heroIcon.classList.add('hidden');
      heroFallback.classList.remove('hidden');
      heroAmbient.style.backgroundImage = '';
    }

    const s = store.session;
    const isThisGame = Boolean(s && s.activeGameId === game.id && s.status !== 'idle');
    heroLive.classList.toggle('hidden', !(isThisGame && s?.status === 'active'));
    renderIconButtonContent(
      toggleBtn,
      isThisGame ? ICONS.Square : ICONS.Play,
      isThisGame ? 'Turn Off' : 'Turn On Presence',
      14
    );
    toggleBtn.classList.toggle('stop', isThisGame);
    afkBtn.classList.toggle('hidden', !isThisGame);
    renderIconButtonContent(
      afkBtn,
      s?.status === 'paused' ? ICONS.Play : ICONS.Moon,
      s?.status === 'paused' ? 'Resume' : 'Quick-AFK',
      14
    );

    alertBanner.classList.add('hidden');
    alertBanner.classList.remove('warn');
    resumeBtn.classList.add('hidden');
    if (s?.status === 'paused') {
      alertBanner.classList.remove('hidden');
      alertBanner.classList.add('warn');
      resumeBtn.classList.remove('hidden');
      const reasonMap: Record<string, string> = {
        quiet_hours: `Quiet Hours active until ${store.settings?.quietHours.endHHMM ?? '08:00'}`,
        manual_afk: 'Paused — Quick-AFK active',
        system_idle: 'Paused — System Idle AFK active',
        real_game_conflict: `Paused while ${s.conflictProcessName ?? 'real game'} is running`,
      };
      alertText.textContent = reasonMap[s.pauseReason] ?? 'Presence paused';
    } else if (s?.errorMessage) {
      alertBanner.classList.remove('hidden');
      alertText.textContent = s.errorMessage;
    }

    presetChips.textContent = '';
    for (const p of game.presets) {
      const wrap = document.createElement('div');
      wrap.className = `preset-chip${store.draft.presetId === p.id ? ' active' : ''}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-chip-btn';
      btn.textContent = p.label;
      btn.addEventListener('click', () => {
        store.updateDraft({
          presetId: p.id,
          activityType: p.activityType ?? game.defaultActivityType ?? 0,
          statusDisplayType: p.statusDisplayType ?? game.defaultStatusDisplayType ?? 0,
          details: p.details,
          detailsUrl: p.detailsUrl ?? '',
          state: p.state,
          stateUrl: p.stateUrl ?? '',
          largeUrl: p.largeUrl ?? game.largeUrl ?? '',
          smallImage: p.smallImage ?? game.smallImage ?? '',
          smallText: p.smallText ?? game.smallText ?? '',
          smallUrl: p.smallUrl ?? game.smallUrl ?? '',
          partyEnabled: Boolean(p.partySize),
          partyCur: p.partySize?.[0] ?? 1,
          partyMax: p.partySize?.[1] ?? 4,
        });
      });
      wrap.appendChild(btn);

      if (game.presets.length > 1) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'preset-chip-del';
        del.title = 'Remove preset';
        del.appendChild(makeIcon(ICONS.X, 11));
        del.addEventListener('click', () => void window.presenceApi.removePreset(game.id, p.id));
        wrap.appendChild(del);
      }
      presetChips.appendChild(wrap);
    }

    const d = store.draft;
    detailsInput.value = d.details;
    stateInput.value = d.state;
    updateCounters();
    timerSelect.value = d.timerMode;
    offsetInput.value = String(d.offsetMinutes);
    countdownInput.value = String(d.countdownMinutes);
    partyChk.checked = d.partyEnabled;
    partyCur.value = String(d.partyCur);
    partyMax.value = String(d.partyMax);
    autoRotateChk.checked = d.autoRotate;
    rotateMinInput.value = String(d.autoRotateMinutes);
    activityTypeSel.value = String(d.activityType);
    statusDisplaySel.value = String(d.statusDisplayType);
    smallImageInput.value = d.smallImage;
    smallTextInput.value = d.smallText;
    detailsUrlInput.value = d.detailsUrl;
    stateUrlInput.value = d.stateUrl;
    largeUrlInput.value = d.largeUrl;
    smallUrlInput.value = d.smallUrl;
    btn1Label.value = d.buttons[0]?.label ?? '';
    btn1Url.value = d.buttons[0]?.url ?? '';
    btn2Label.value = d.buttons[1]?.label ?? '';
    btn2Url.value = d.buttons[1]?.url ?? '';
    btnHintCaption.classList.toggle('hidden', d.buttons.length === 0);
    renderTimerVisibility();
    renderCooldown();
  }

  store.subscribe((topics) => {
    if (topics.has('catalog')) renderBadgesDropdown();
    if (topics.has('games') || topics.has('selection') || topics.has('session') || topics.has('draft')) {
      renderAll();
    }
  });
}
