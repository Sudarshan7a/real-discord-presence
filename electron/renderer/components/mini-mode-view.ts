import type { RendererStore } from '../state/store';
import { ICONS, renderIconButtonContent } from '../utils/icons';

function formatElapsed(startTimestamp: number | null | undefined): string {
  if (!startTimestamp) return '00:00';
  const sec = Math.max(0, Math.floor(Date.now() / 1000) - startTimestamp);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function mountMiniModeView(store: RendererStore): {
  enterMiniMode: () => Promise<void>;
  exitMiniMode: () => Promise<void>;
} {
  const miniShell = document.getElementById('v3-mini-mode-view') as HTMLElement;
  const appShell = document.querySelector('.app-shell') as HTMLElement;

  let active = false;
  let alwaysOnTop = false;

  async function enterMiniMode(): Promise<void> {
    if (active) return;
    const res = await window.presenceApi.setMiniMode(true);
    active = res.miniMode;
    syncVisibility();
    render();
  }

  async function exitMiniMode(): Promise<void> {
    if (!active) return;
    const res = await window.presenceApi.setMiniMode(false);
    active = res.miniMode;
    syncVisibility();
  }

  function syncVisibility(): void {
    document.body.classList.toggle('mini-mode-active', active);
    miniShell?.classList.toggle('hidden', !active);
    appShell?.classList.toggle('hidden', active);
  }

  function render(): void {
    if (!active || !miniShell) return;
    miniShell.textContent = '';

    const game = store.getSelectedGame();
    const pack = store.getSelectedPack();
    const session = store.session;
    const isLive = session?.status === 'active' || session?.status === 'paused';

    // Top bar: Title + live tabular timer + Always-on-Top Pin + Expand
    const top = document.createElement('div');
    top.className = 'mini-top-row';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'mini-title-wrap';
    const dot = document.createElement('span');
    dot.className = `status-dot${session?.status === 'active' ? ' live' : session?.status === 'paused' ? ' paused' : ''}`;
    const title = document.createElement('strong');
    title.className = 'mini-game-title';
    title.textContent = game?.customNameOverride || game?.name || 'No Game';
    const timer = document.createElement('span');
    timer.className = 'mono-muted tabular mini-timer';
    timer.textContent = isLive ? formatElapsed(session?.startTimestamp) : 'Idle';
    titleWrap.append(dot, title, timer);

    const winBtns = document.createElement('div');
    winBtns.className = 'mini-win-btns';

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = `btn btn-sm ${alwaysOnTop ? 'btn-primary' : 'btn-ghost'}`;
    pinBtn.title = 'Always on Top';
    renderIconButtonContent(pinBtn, ICONS.Pin, undefined, 12);
    pinBtn.addEventListener('click', async () => {
      const res = await window.presenceApi.setAlwaysOnTop(!alwaysOnTop);
      alwaysOnTop = res.alwaysOnTop;
      render();
    });

    const expandBtn = document.createElement('button');
    expandBtn.type = 'button';
    expandBtn.className = 'btn btn-ghost btn-sm';
    expandBtn.title = 'Expand to Full App';
    expandBtn.textContent = 'Expand';
    expandBtn.addEventListener('click', () => void exitMiniMode());

    winBtns.append(pinBtn, expandBtn);
    top.append(titleWrap, winBtns);
    miniShell.appendChild(top);

    // Middle: 1-Click Activity Switcher & Details preview
    const mid = document.createElement('div');
    mid.className = 'mini-mid-row';

    const actSelect = document.createElement('select');
    actSelect.className = 'mini-activity-select';
    if (pack && pack.activities.length > 0) {
      for (const act of pack.activities) {
        const opt = document.createElement('option');
        opt.value = `pack:${act.id}`;
        opt.textContent = act.label;
        opt.selected = store.selectedPackActivityId === act.id || store.draft.presetId === act.id;
        actSelect.appendChild(opt);
      }
    } else if (game) {
      for (const p of game.presets) {
        const opt = document.createElement('option');
        opt.value = `preset:${p.id}`;
        opt.textContent = p.label;
        opt.selected = store.draft.presetId === p.id;
        actSelect.appendChild(opt);
      }
    }
    actSelect.addEventListener('change', async () => {
      const val = actSelect.value;
      if (val.startsWith('pack:') && pack && game) {
        const actId = val.slice(5);
        store.selectedPackActivityId = actId;
        const res = await window.presenceApi.composePackActivity({ gameId: pack.gameId, activityId: actId });
        if (res) {
          store.updateDraft({
            presetId: actId,
            details: res.payload.details ?? '',
            state: res.payload.state ?? '',
            activityType: res.payload.type,
            statusDisplayType: res.payload.status_display_type ?? 0,
            partyEnabled: Boolean(res.payload.party?.size),
            partyCur: res.payload.party?.size[0] ?? 1,
            partyMax: res.payload.party?.size[1] ?? 4,
          });
          if (session?.status === 'active') {
            await window.presenceApi.updateActivity({
              details: res.payload.details ?? '',
              state: res.payload.state ?? '',
              activityType: res.payload.type,
              statusDisplayType: res.payload.status_display_type ?? 0,
              partySize: res.payload.party?.size,
            });
          }
        }
      } else if (val.startsWith('preset:') && game) {
        const preset = game.presets.find((p) => p.id === val.slice(7));
        if (preset) {
          store.updateDraft({ presetId: preset.id, details: preset.details, state: preset.state });
          if (session?.status === 'active') {
            await window.presenceApi.updateActivity({ details: preset.details, state: preset.state });
          }
        }
      }
      store.emit('composer');
      render();
    });

    const summary = document.createElement('div');
    summary.className = 'mini-summary-line';
    summary.textContent = `${store.draft.details || 'Ready'} · ${store.draft.state || 'Online'}`;
    mid.append(actSelect, summary);
    miniShell.appendChild(mid);

    // Bottom: Next Step | Quick-AFK | Turn On / Off
    const bottom = document.createElement('div');
    bottom.className = 'mini-actions-row';

    const nextStepBtn = document.createElement('button');
    nextStepBtn.type = 'button';
    nextStepBtn.className = 'btn btn-ghost btn-sm';
    nextStepBtn.textContent = 'Next Step';
    nextStepBtn.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('v3:next-flow-step'));
    });

    const afkBtn = document.createElement('button');
    afkBtn.type = 'button';
    afkBtn.className = 'btn btn-secondary btn-sm';
    afkBtn.textContent = session?.pauseReason === 'manual_afk' ? 'Un-AFK' : 'Quick-AFK';
    afkBtn.addEventListener('click', () => void window.presenceApi.toggleAfk());

    const powerBtn = document.createElement('button');
    powerBtn.type = 'button';
    powerBtn.className = `btn btn-sm ${isLive ? 'btn-danger' : 'btn-launch'}`;
    powerBtn.textContent = isLive ? 'Turn Off' : 'Turn On';
    powerBtn.addEventListener('click', async () => {
      if (isLive) {
        await window.presenceApi.turnOff();
      } else if (game) {
        await window.presenceApi.turnOn({
          gameId: game.id,
          presetId: store.draft.presetId ?? undefined,
          details: store.draft.details,
          state: store.draft.state,
          activityType: store.draft.activityType,
          statusDisplayType: store.draft.statusDisplayType,
        });
      }
    });

    bottom.append(nextStepBtn, afkBtn, powerBtn);
    miniShell.appendChild(bottom);
  }

  store.subscribe((topics) => {
    if (
      active &&
      (topics.has('session') || topics.has('selection') || topics.has('draft') || topics.has('composer'))
    ) {
      render();
    }
  });

  setInterval(() => {
    if (active) render();
  }, 1000);

  window.addEventListener('v3:toggle-mini-mode', () => {
    if (active) void exitMiniMode();
    else void enterMiniMode();
  });

  return { enterMiniMode, exitMiniMode };
}
