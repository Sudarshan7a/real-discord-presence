import type { RendererStore } from '../state/store';
import type { AppSettings } from '../types';
import { mountV25Controls } from './v25-controls';

export function mountSettingsPanel(store: RendererStore): void {
  const v25 = mountV25Controls(store);
  const diagUser = document.getElementById('diag-user') as HTMLElement;
  const diagPipe = document.getElementById('diag-pipe') as HTMLElement;
  const diagAck = document.getElementById('diag-ack') as HTMLElement;
  const diagLogs = document.getElementById('diag-logs') as HTMLElement;
  const telemetryDot = document.getElementById('telemetry-dot') as HTMLElement;
  const telemetryText = document.getElementById('telemetry-text') as HTMLElement;

  const themeSelect = document.getElementById('select-theme') as HTMLSelectElement;
  const minTrayChk = document.getElementById('chk-minimize-tray') as HTMLInputElement;
  const startWinChk = document.getElementById('chk-start-windows') as HTMLInputElement;
  const quietChk = document.getElementById('chk-quiet-enabled') as HTMLInputElement;
  const quietStart = document.getElementById('input-quiet-start') as HTMLInputElement;
  const quietEnd = document.getElementById('input-quiet-end') as HTMLInputElement;
  const idleChk = document.getElementById('chk-idle-enabled') as HTMLInputElement;
  const idleMin = document.getElementById('input-idle-min') as HTMLInputElement;
  const idleBehavior = document.getElementById('select-idle-behavior') as HTMLSelectElement;
  const varRegion = document.getElementById('input-var-region') as HTMLInputElement;
  const varRank = document.getElementById('input-var-rank') as HTMLInputElement;
  const conflictChk = document.getElementById('chk-conflict-enabled') as HTMLInputElement;
  const conflictExes = document.getElementById('input-conflict-exes') as HTMLInputElement;
  const exportBtn = document.getElementById('btn-export-lib') as HTMLButtonElement;
  const importBtn = document.getElementById('btn-import-lib') as HTMLButtonElement;

  function applyTheme(theme: AppSettings['theme']): void {
    document.documentElement.dataset.theme = theme;
  }

  async function savePatch(patch: Partial<AppSettings>): Promise<void> {
    const updated = await window.presenceApi.updateSettings(patch);
    store.settings = updated;
    applyTheme(updated.theme);
    store.emit('settings');
  }

  themeSelect.addEventListener('change', () => {
    void savePatch({ theme: themeSelect.value as AppSettings['theme'] });
  });
  minTrayChk.addEventListener('change', () => void savePatch({ minimizeToTray: minTrayChk.checked }));
  startWinChk.addEventListener('change', () => void savePatch({ startWithWindows: startWinChk.checked }));

  for (const el of [quietChk, quietStart, quietEnd]) {
    el.addEventListener('change', () => {
      void savePatch({
        quietHours: {
          enabled: quietChk.checked,
          startHHMM: quietStart.value || '02:00',
          endHHMM: quietEnd.value || '08:00',
        },
      });
    });
  }

  for (const el of [idleChk, idleMin, idleBehavior]) {
    el.addEventListener('change', () => {
      const prev = store.settings?.idleAfk;
      void savePatch({
        idleAfk: {
          enabled: idleChk.checked,
          thresholdMinutes: Math.max(1, Number(idleMin.value) || 15),
          behavior: idleBehavior.value as 'hide' | 'afk_status',
          afkDetails: prev?.afkDetails ?? 'Away from Keyboard',
          afkState: prev?.afkState ?? 'Be Right Back',
        },
      });
    });
  }

  for (const el of [varRegion, varRank]) {
    el.addEventListener('change', () => {
      void savePatch({
        templateVars: {
          region: varRegion.value.trim() || 'Global',
          rank: varRank.value.trim() || 'Unranked',
        },
      });
    });
  }

  for (const el of [conflictChk, conflictExes]) {
    el.addEventListener('change', () => {
      const watchedProcesses = conflictExes.value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      void savePatch({
        conflictPause: {
          enabled: conflictChk.checked,
          watchedProcesses,
        },
      });
    });
  }

  exportBtn.addEventListener('click', () => void window.presenceApi.exportLibrary());
  importBtn.addEventListener('click', async () => {
    const res = await window.presenceApi.importLibrary();
    if (res.imported) {
      store.setGames(await window.presenceApi.getGames(true));
    }
  });

  function renderSettings(): void {
    const st = store.settings;
    if (!st) return;
    applyTheme(st.theme);
    themeSelect.value = st.theme;
    minTrayChk.checked = st.minimizeToTray;
    startWinChk.checked = st.startWithWindows;
    quietChk.checked = st.quietHours.enabled;
    quietStart.value = st.quietHours.startHHMM;
    quietEnd.value = st.quietHours.endHHMM;
    idleChk.checked = st.idleAfk.enabled;
    idleMin.value = String(st.idleAfk.thresholdMinutes);
    idleBehavior.value = st.idleAfk.behavior;
    varRegion.value = st.templateVars.region;
    varRank.value = st.templateVars.rank;
    conflictChk.checked = st.conflictPause.enabled;
    conflictExes.value = st.conflictPause.watchedProcesses.join(', ');
    v25.syncFromSettings(st);
  }

  async function renderSessionDiagnostics(): Promise<void> {
    const s = store.session;
    diagUser.textContent = s?.discordUser ?? '—';
    diagPipe.textContent = s && s.pipeIndex >= 0 ? `discord-ipc-${s.pipeIndex}` : 'Disconnected';
    diagAck.textContent = s?.lastAckMs != null ? `${s.lastAckMs} ms` : '—';

    telemetryDot.className = `status-dot${
      s?.status === 'active'
        ? ' live'
        : s?.status === 'paused' || s?.status === 'reconnecting'
          ? ' paused'
          : s?.status === 'error'
            ? ' error'
            : ''
    }`;
    telemetryText.textContent =
      s?.status === 'active' && s.pipeIndex >= 0
        ? `discord-ipc-${s.pipeIndex} · ${s.lastAckMs ?? 0}ms`
        : s?.status === 'paused'
          ? `Paused (${s.pauseReason.replace(/_/g, ' ')})`
          : s?.status === 'reconnecting'
            ? 'Reconnecting to Discord...'
            : s?.status === 'error'
              ? `Error: ${s.errorCode ?? 'RPC'}`
              : 'Discord IPC Idle';

    const logs = await window.presenceApi.getLogs();
    diagLogs.textContent = '';
    for (const entry of logs.slice(0, 15)) {
      const line = document.createElement('div');
      line.className = entry.level === 'error' ? 'log-error' : entry.level === 'warn' ? 'log-warn' : '';
      const time = new Date(entry.at).toLocaleTimeString([], { hour12: false });
      line.textContent = `[${time}] ${entry.message}`;
      diagLogs.appendChild(line);
    }
  }

  store.subscribe((topics) => {
    if (topics.has('settings')) renderSettings();
    if (topics.has('session')) void renderSessionDiagnostics();
  });
}
