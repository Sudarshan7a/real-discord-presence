import type { RendererStore } from '../state/store';
import type { ActivityType, StatusDisplayType } from '../types';
import { ICONS, renderIconButtonContent } from '../utils/icons';
import { animateModalOpen } from '../utils/motion';

export function mountEditGameModal(store: RendererStore): { open: () => void } {
  const backdrop = document.getElementById('modal-edit') as HTMLElement;
  const dialog = document.getElementById('modal-edit-dialog') as HTMLElement;
  const closeBtn = document.getElementById('btn-close-edit') as HTMLButtonElement;
  renderIconButtonContent(closeBtn, ICONS.X, undefined, 16);
  const nameInput = document.getElementById('edit-name') as HTMLInputElement;
  const clientIdInput = document.getElementById('edit-client-id') as HTMLInputElement;
  const iconUrlInput = document.getElementById('edit-icon-url') as HTMLInputElement;
  const regionInput = document.getElementById('edit-region') as HTMLInputElement;
  const tagsInput = document.getElementById('edit-tags') as HTMLInputElement;
  const defaultTypeSel = document.getElementById('edit-default-type') as HTMLSelectElement;
  const defaultDisplaySel = document.getElementById('edit-default-display') as HTMLSelectElement;
  const portalAssetsSel = document.getElementById('edit-portal-assets') as HTMLSelectElement;
  const loadAssetsBtn = document.getElementById('btn-edit-load-assets') as HTMLButtonElement;
  const duplicateBtn = document.getElementById('btn-duplicate-game') as HTMLButtonElement;
  const saveBtn = document.getElementById('btn-save-edit') as HTMLButtonElement;
  const errEl = document.getElementById('edit-error') as HTMLElement;

  let editingGameId: string | null = null;

  function open(): void {
    const game = store.getSelectedGame();
    if (!game) return;
    editingGameId = game.id;
    nameInput.value = game.name;
    clientIdInput.value = game.clientId;
    iconUrlInput.value = game.iconUrl ?? '';
    regionInput.value = game.regionTag ?? '';
    tagsInput.value = game.tags.join(', ');
    defaultTypeSel.value = String(game.defaultActivityType);
    defaultDisplaySel.value = String(game.defaultStatusDisplayType);
    errEl.classList.add('hidden');
    errEl.textContent = '';
    backdrop.classList.remove('hidden');
    animateModalOpen(dialog);
    nameInput.focus();
  }

  function close(): void {
    backdrop.classList.add('hidden');
    editingGameId = null;
  }

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  loadAssetsBtn.addEventListener('click', async () => {
    const res = await window.presenceApi.listAssetsForApp(clientIdInput.value.trim(), false);
    portalAssetsSel.textContent = '';
    const head = document.createElement('option');
    head.value = '';
    head.textContent = res.assets.length > 0 ? 'Select Portal asset key...' : (res.error ?? 'No assets');
    portalAssetsSel.appendChild(head);
    for (const a of res.assets) {
      const opt = document.createElement('option');
      opt.value = a.name;
      opt.textContent = `${a.name} (#${a.id})`;
      portalAssetsSel.appendChild(opt);
    }
  });

  portalAssetsSel.addEventListener('change', () => {
    if (portalAssetsSel.value) iconUrlInput.value = portalAssetsSel.value;
  });

  duplicateBtn.addEventListener('click', async () => {
    if (!editingGameId) return;
    const copy = await window.presenceApi.duplicateGame(editingGameId);
    store.setGames(await window.presenceApi.getGames(true));
    store.selectGame(copy.id);
    close();
  });

  saveBtn.addEventListener('click', async () => {
    if (!editingGameId) return;
    const name = nameInput.value.trim();
    const clientId = clientIdInput.value.trim();
    const iconUrl = iconUrlInput.value.trim();

    if (!name) {
      errEl.textContent = 'Display name is required.';
      errEl.classList.remove('hidden');
      return;
    }
    if (clientId && !/^\d{17,20}$/.test(clientId)) {
      errEl.textContent = 'Application ID must be 17–20 digits (or blank).';
      errEl.classList.remove('hidden');
      return;
    }

    const tags = tagsInput.value
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12);

    await window.presenceApi.updateGame(editingGameId, {
      name,
      clientId,
      iconUrl: iconUrl || null,
      regionTag: regionInput.value.trim() || undefined,
      tags,
      defaultActivityType: Number(defaultTypeSel.value) as ActivityType,
      defaultStatusDisplayType: Number(defaultDisplaySel.value) as StatusDisplayType,
    });

    store.setGames(await window.presenceApi.getGames(true));
    close();
  });

  return { open };
}
