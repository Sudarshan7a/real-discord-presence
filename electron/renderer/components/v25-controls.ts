import type { RendererStore } from '../state/store';
import type { AppSettings, DiscoveredPipe } from '../types';

export function mountV25Controls(store: RendererStore): { syncFromSettings: (s: AppSettings) => void } {
  const slot = document.getElementById('v25-settings-slot');
  if (!slot) {
    return { syncFromSettings: () => {} };
  }

  const divider = document.createElement('div');
  divider.className = 'divider';

  const startupField = document.createElement('div');
  startupField.className = 'field';
  const startupLbl = document.createElement('label');
  startupLbl.textContent = 'Startup Behavior';
  const startupSel = document.createElement('select');
  for (const [val, label] of [
    ['idle', 'Start Idle'],
    ['resume_last', 'Resume Last Game (after 3s)'],
  ] as const) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = label;
    startupSel.appendChild(opt);
  }
  startupField.append(startupLbl, startupSel);

  const pipeField = document.createElement('div');
  pipeField.className = 'field';
  const pipeLbl = document.createElement('label');
  pipeLbl.textContent = 'Discord Client / Pipe';
  const pipeRow = document.createElement('div');
  pipeRow.className = 'inline-form';
  const pipeSel = document.createElement('select');
  const scanBtn = document.createElement('button');
  scanBtn.type = 'button';
  scanBtn.className = 'btn btn-ghost btn-sm';
  scanBtn.textContent = 'Scan';
  pipeRow.append(pipeSel, scanBtn);
  pipeField.append(pipeLbl, pipeRow);

  const hotkeyField = document.createElement('div');
  hotkeyField.className = 'field';
  const hotkeyLbl = document.createElement('label');
  hotkeyLbl.textContent = 'Global Hotkeys (e.g. CommandOrControl+Alt+P)';
  const toggleHotkeyInput = document.createElement('input');
  toggleHotkeyInput.type = 'text';
  toggleHotkeyInput.placeholder = 'Toggle Presence (optional)';
  const afkHotkeyInput = document.createElement('input');
  afkHotkeyInput.type = 'text';
  afkHotkeyInput.placeholder = 'Toggle Quick-AFK (optional)';
  const saveHotkeysBtn = document.createElement('button');
  saveHotkeysBtn.type = 'button';
  saveHotkeysBtn.className = 'btn btn-ghost btn-sm';
  saveHotkeysBtn.textContent = 'Apply Hotkeys';
  const hotkeyMsg = document.createElement('div');
  hotkeyMsg.className = 'warn-note hidden';
  hotkeyField.append(hotkeyLbl, toggleHotkeyInput, afkHotkeyInput, saveHotkeysBtn, hotkeyMsg);

  slot.append(divider, startupField, pipeField, hotkeyField);

  function renderPipeOptions(discovered: DiscoveredPipe[] = [], selected: number | null = null): void {
    pipeSel.textContent = '';
    const autoOpt = document.createElement('option');
    autoOpt.value = '';
    autoOpt.textContent = 'Auto (First Available)';
    pipeSel.appendChild(autoOpt);

    const byIndex = new Map(discovered.map((d) => [d.pipeIndex, d]));
    for (let i = 0; i < 10; i++) {
      const opt = document.createElement('option');
      opt.value = String(i);
      const hit = byIndex.get(i);
      opt.textContent = hit
        ? hit.status === 'available'
          ? `discord-ipc-${i} (${hit.username ?? 'Discord'})`
          : `discord-ipc-${i} (Admin Mismatch)`
        : `discord-ipc-${i}`;
      pipeSel.appendChild(opt);
    }
    pipeSel.value = selected !== null ? String(selected) : '';
  }

  renderPipeOptions([], null);

  startupSel.addEventListener('change', async () => {
    const updated = await window.presenceApi.updateSettings({
      startupBehavior: startupSel.value as AppSettings['startupBehavior'],
    });
    store.settings = updated;
  });

  pipeSel.addEventListener('change', async () => {
    const raw = pipeSel.value;
    const preferredPipeIndex = raw === '' ? null : Number(raw);
    const updated = await window.presenceApi.updateSettings({ preferredPipeIndex });
    store.settings = updated;
  });

  scanBtn.addEventListener('click', async () => {
    scanBtn.disabled = true;
    try {
      const pipes = await window.presenceApi.discoverPipes();
      renderPipeOptions(pipes, store.settings?.preferredPipeIndex ?? null);
    } finally {
      scanBtn.disabled = false;
    }
  });

  saveHotkeysBtn.addEventListener('click', async () => {
    const res = await window.presenceApi.updateHotkeys({
      globalToggleHotkey: toggleHotkeyInput.value.trim(),
      globalAfkHotkey: afkHotkeyInput.value.trim(),
    });
    store.settings = res.settings;
    const errs = [res.errors.globalToggleHotkey, res.errors.globalAfkHotkey].filter(Boolean);
    if (errs.length > 0) {
      hotkeyMsg.textContent = errs.join(' ');
      hotkeyMsg.classList.remove('hidden');
    } else {
      hotkeyMsg.classList.add('hidden');
    }
  });

  return {
    syncFromSettings: (s: AppSettings) => {
      startupSel.value = s.startupBehavior;
      pipeSel.value = s.preferredPipeIndex !== null ? String(s.preferredPipeIndex) : '';
      toggleHotkeyInput.value = s.globalToggleHotkey;
      afkHotkeyInput.value = s.globalAfkHotkey;
    },
  };
}
