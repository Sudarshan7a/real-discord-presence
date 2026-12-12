import type { RendererStore } from '../state/store';
import type { CatalogGame } from '../types';
import { ICONS, renderIconButtonContent } from '../utils/icons';
import { animateModalOpen, animateStaggerItems, enableAutoAnimate } from '../utils/motion';

export function mountAddGameModal(store: RendererStore): { open: () => void } {
  const backdrop = document.getElementById('modal-add') as HTMLElement;
  const dialog = document.getElementById('modal-add-dialog') as HTMLElement;
  const closeBtn = document.getElementById('btn-close-add') as HTMLButtonElement;
  renderIconButtonContent(closeBtn, ICONS.X, undefined, 16);
  const tabCatalog = document.getElementById('tab-catalog') as HTMLButtonElement;
  const tabCustom = document.getElementById('tab-custom') as HTMLButtonElement;
  const paneCatalog = document.getElementById('pane-catalog') as HTMLElement;
  const paneCustom = document.getElementById('pane-custom') as HTMLElement;

  const searchInput = document.getElementById('input-catalog-search') as HTMLInputElement;
  const resultsEl = document.getElementById('catalog-results') as HTMLElement;
  enableAutoAnimate(resultsEl, 160);

  const customName = document.getElementById('custom-name') as HTMLInputElement;
  const customClientId = document.getElementById('custom-client-id') as HTMLInputElement;
  const customIconUrl = document.getElementById('custom-icon-url') as HTMLInputElement;
  const customDetails = document.getElementById('custom-details') as HTMLInputElement;
  const customState = document.getElementById('custom-state') as HTMLInputElement;
  const customAssetsSelect = document.getElementById('custom-portal-assets') as HTMLSelectElement;
  const btnLoadCustomAssets = document.getElementById('btn-load-custom-assets') as HTMLButtonElement;
  const customErr = document.getElementById('custom-error') as HTMLElement;
  const saveCustomBtn = document.getElementById('btn-save-custom-game') as HTMLButtonElement;

  let searchTimer: number | null = null;

  function setTab(mode: 'catalog' | 'custom'): void {
    tabCatalog.classList.toggle('active', mode === 'catalog');
    tabCustom.classList.toggle('active', mode === 'custom');
    paneCatalog.classList.toggle('hidden', mode !== 'catalog');
    paneCustom.classList.toggle('hidden', mode !== 'custom');
    if (mode === 'catalog') searchInput.focus();
    else customName.focus();
  }

  function open(): void {
    customErr.classList.add('hidden');
    customErr.textContent = '';
    setTab('catalog');
    backdrop.classList.remove('hidden');
    animateModalOpen(dialog);
    void runSearch('');
  }

  function close(): void {
    backdrop.classList.add('hidden');
  }

  async function runSearch(query: string): Promise<void> {
    const games = await window.presenceApi.searchCatalog(query);
    renderResults(games);
  }

  function renderResults(games: CatalogGame[]): void {
    resultsEl.textContent = '';
    if (games.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'muted-small';
      empty.textContent = 'No matching Discord catalog games found. Try Custom App ID.';
      resultsEl.appendChild(empty);
      return;
    }

    for (const g of games) {
      const row = document.createElement('div');
      row.className = 'catalog-row';

      const left = document.createElement('div');
      left.className = 'catalog-row-left';

      if (g.iconUrl && g.iconUrl.startsWith('https://')) {
        const img = document.createElement('img');
        img.className = 'game-item-icon';
        img.src = g.iconUrl;
        img.alt = '';
        left.appendChild(img);
      } else {
        const fb = document.createElement('div');
        fb.className = 'game-item-fallback';
        fb.textContent = g.name.slice(0, 1).toUpperCase();
        left.appendChild(fb);
      }

      const name = document.createElement('span');
      name.className = 'catalog-row-name';
      name.textContent = g.name;
      left.appendChild(name);

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'btn btn-secondary btn-sm';
      addBtn.textContent = 'Add';
      addBtn.addEventListener('click', async () => {
        const saved = await window.presenceApi.addCatalogGame(g);
        store.setGames(await window.presenceApi.getGames(true));
        store.selectGame(saved.id);
        close();
      });

      row.appendChild(left);
      row.appendChild(addBtn);
      resultsEl.appendChild(row);
    }
    animateStaggerItems(Array.from(resultsEl.children).slice(0, 10));
  }

  tabCatalog.addEventListener('click', () => setTab('catalog'));
  tabCustom.addEventListener('click', () => setTab('custom'));
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  searchInput.addEventListener('input', () => {
    if (searchTimer) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => void runSearch(searchInput.value), 120);
  });

  btnLoadCustomAssets.addEventListener('click', async () => {
    const appId = customClientId.value.trim();
    const res = await window.presenceApi.listAssetsForApp(appId, false);
    customAssetsSelect.textContent = '';
    const head = document.createElement('option');
    head.value = '';
    head.textContent = res.assets.length > 0 ? 'Select Portal asset key...' : (res.error ?? 'No assets found');
    customAssetsSelect.appendChild(head);
    for (const asset of res.assets) {
      const opt = document.createElement('option');
      opt.value = asset.name;
      opt.textContent = `${asset.name} (#${asset.id})`;
      customAssetsSelect.appendChild(opt);
    }
  });

  customAssetsSelect.addEventListener('change', () => {
    if (customAssetsSelect.value) {
      customIconUrl.value = customAssetsSelect.value;
    }
  });

  saveCustomBtn.addEventListener('click', async () => {
    const name = customName.value.trim();
    const clientId = customClientId.value.trim();
    const iconUrl = customIconUrl.value.trim();

    if (!name) {
      customErr.textContent = 'Enter a game name.';
      customErr.classList.remove('hidden');
      return;
    }
    if (!/^\d{17,20}$/.test(clientId)) {
      customErr.textContent = 'Application ID must be 17–20 digits.';
      customErr.classList.remove('hidden');
      return;
    }
    if (iconUrl) {
      const check = await window.presenceApi.validateAssetUrl(iconUrl);
      if (!check.valid && check.warning) {
        customErr.textContent = check.warning;
        customErr.classList.remove('hidden');
        return;
      }
    }

    const saved = await window.presenceApi.addCustomGame({
      name,
      clientId,
      iconUrl: iconUrl || null,
      details: customDetails.value.trim() || 'In Game',
      state: customState.value.trim() || 'Playing',
    });
    store.setGames(await window.presenceApi.getGames(true));
    store.selectGame(saved.id);
    close();
  });

  return { open };
}
