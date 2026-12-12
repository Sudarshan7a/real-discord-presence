import type { RendererStore } from '../state/store';
import type { SavedGame } from '../types';
import { ICONS, makeIcon, renderIconButtonContent } from '../utils/icons';
import { enableAutoAnimate } from '../utils/motion';

function makeChip(label: string, active: boolean, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `filter-chip${active ? ' active' : ''}`;
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  return btn;
}

export function mountSidebar(
  store: RendererStore,
  callbacks: { onOpenAddModal: () => void; onOpenCommandPalette: () => void }
): void {
  const listEl = document.getElementById('game-list') as HTMLElement;
  const filterInput = document.getElementById('input-filter-games') as HTMLInputElement;
  const showHiddenChk = document.getElementById('chk-show-hidden') as HTMLInputElement;
  const chipRow = document.getElementById('sidebar-filter-chips') as HTMLElement;
  const statusEl = document.getElementById('sidebar-status-text') as HTMLElement;
  const catalogBadge = document.getElementById('catalog-count-badge') as HTMLElement;
  const refreshBtn = document.getElementById('btn-refresh-catalog') as HTMLButtonElement;
  const addBtn = document.getElementById('btn-open-add-modal') as HTMLButtonElement;
  const paletteBtn = document.getElementById('btn-open-palette') as HTMLButtonElement;

  const brandSlot = document.getElementById('brand-icon-slot');
  const searchSlot = document.getElementById('sidebar-search-icon');
  if (brandSlot) brandSlot.appendChild(makeIcon(ICONS.Gamepad2, 16));
  if (searchSlot) searchSlot.appendChild(makeIcon(ICONS.Search, 14));
  renderIconButtonContent(addBtn, ICONS.Plus, 'Add', 14);
  renderIconButtonContent(refreshBtn, ICONS.RefreshCw, 'Refresh', 13);

  enableAutoAnimate(listEl, 180);

  addBtn.addEventListener('click', callbacks.onOpenAddModal);
  paletteBtn.addEventListener('click', callbacks.onOpenCommandPalette);

  filterInput.addEventListener('input', () => {
    store.filters.query = filterInput.value.trim().toLowerCase();
    renderList();
  });

  showHiddenChk.addEventListener('change', () => {
    store.filters.showHidden = showHiddenChk.checked;
    renderList();
  });

  refreshBtn.addEventListener('click', async () => {
    refreshBtn.disabled = true;
    catalogBadge.textContent = 'Refreshing...';
    try {
      const res = await window.presenceApi.refreshCatalog();
      store.catalogStatus = res.status;
      store.setGames(await window.presenceApi.getGames(true));
      renderCatalog();
    } catch {
      catalogBadge.textContent = 'Refresh failed';
    } finally {
      refreshBtn.disabled = false;
    }
  });

  function renderChips(): void {
    chipRow.textContent = '';
    const regions = new Set<string>();
    const tags = new Set<string>();
    for (const g of store.games) {
      if (g.regionTag) regions.add(g.regionTag);
      for (const t of g.tags) tags.add(t);
    }

    if (regions.size === 0 && tags.size === 0) return;

    chipRow.appendChild(
      makeChip('All', !store.filters.tag && !store.filters.region, () => {
        store.filters.tag = null;
        store.filters.region = null;
        renderChips();
        renderList();
      })
    );

    for (const r of [...regions].slice(0, 3)) {
      chipRow.appendChild(
        makeChip(r, store.filters.region === r, () => {
          store.filters.region = store.filters.region === r ? null : r;
          renderChips();
          renderList();
        })
      );
    }

    for (const t of [...tags].slice(0, 5)) {
      chipRow.appendChild(
        makeChip(t, store.filters.tag === t, () => {
          store.filters.tag = store.filters.tag === t ? null : t;
          renderChips();
          renderList();
        })
      );
    }
  }

  function appendSectionLabel(text: string): void {
    const lbl = document.createElement('div');
    lbl.className = 'sidebar-section-label';
    lbl.textContent = text;
    listEl.appendChild(lbl);
  }

  function renderList(): void {
    listEl.textContent = '';
    const q = store.filters.query;
    const filtered = store.games.filter((g) => {
      if (!store.filters.showHidden && !g.enabled) return false;
      if (store.filters.region && g.regionTag !== store.filters.region) return false;
      if (store.filters.tag && !g.tags.includes(store.filters.tag)) return false;
      if (q && !g.name.toLowerCase().includes(q) && !g.tags.some((t) => t.toLowerCase().includes(q))) {
        return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'muted-small';
      empty.style.padding = '12px 8px';
      empty.textContent = 'No games match filters.';
      listEl.appendChild(empty);
      return;
    }

    const pinned = filtered.filter((g) => g.pinned);
    const others = filtered.filter((g) => !g.pinned);

    if (pinned.length > 0 && others.length > 0) {
      appendSectionLabel('Pinned');
      for (const g of pinned) listEl.appendChild(buildGameRow(g));
      appendSectionLabel('Library');
      for (const g of others) listEl.appendChild(buildGameRow(g));
    } else {
      for (const g of filtered) listEl.appendChild(buildGameRow(g));
    }
  }

  function buildGameRow(game: SavedGame): HTMLElement {
    const row = document.createElement('button');
    row.type = 'button';
    row.dataset.id = game.id;
    const isSelected = game.id === store.selectedGameId;
    const isActiveSession =
      store.session?.activeGameId === game.id &&
      (store.session.status === 'active' || store.session.status === 'paused');
    const isLive = store.session?.activeGameId === game.id && store.session.status === 'active';

    row.className = `game-item${isSelected ? ' selected' : ''}${isLive ? ' is-live' : ''}${!game.enabled ? ' dimmed' : ''}`;
    row.addEventListener('click', () => store.selectGame(game.id));

    if (game.iconUrl && (game.iconUrl.startsWith('https://') || game.iconUrl.startsWith('data:'))) {
      const img = document.createElement('img');
      img.className = 'game-item-icon';
      img.src = game.iconUrl;
      img.alt = '';
      row.appendChild(img);
    } else {
      const fb = document.createElement('div');
      fb.className = 'game-item-fallback';
      fb.textContent = game.name.slice(0, 1).toUpperCase();
      row.appendChild(fb);
    }

    const meta = document.createElement('div');
    meta.className = 'game-item-meta';

    const title = document.createElement('div');
    title.className = 'game-item-title';
    title.textContent = game.name;
    meta.appendChild(title);

    const sub = document.createElement('div');
    sub.className = 'game-item-sub';
    sub.textContent = game.clientId ? (game.regionTag ?? game.source) : 'Needs App ID';
    meta.appendChild(sub);
    row.appendChild(meta);

    if (isActiveSession) {
      const dot = document.createElement('span');
      dot.className = `status-dot ${store.session?.status === 'paused' ? 'paused' : 'live'}`;
      dot.title = store.session?.status === 'paused' ? 'Paused' : 'Live';
      row.appendChild(dot);
    } else if (game.pinned) {
      const pinIcon = makeIcon(ICONS.Pin, 12);
      pinIcon.style.opacity = '0.55';
      row.appendChild(pinIcon);
    }

    return row;
  }

  function renderStatus(): void {
    const s = store.session;
    if (!s || s.status === 'idle') statusEl.textContent = 'Idle';
    else if (s.status === 'active') statusEl.textContent = `Live · ${s.activeGameName ?? ''}`;
    else if (s.status === 'paused') statusEl.textContent = `Paused · ${s.pauseReason.replace(/_/g, ' ')}`;
    else if (s.status === 'reconnecting') statusEl.textContent = 'Reconnecting...';
    else if (s.status === 'error') statusEl.textContent = 'Discord Error';
    else statusEl.textContent = 'Connecting...';
  }

  function renderCatalog(): void {
    const st = store.catalogStatus;
    if (!st) return;
    catalogBadge.textContent = st.totalGames > 0
      ? `${st.totalGames.toLocaleString()} games`
      : 'Offline catalog';
  }

  store.subscribe((topics) => {
    if (topics.has('games')) {
      renderChips();
      renderList();
    } else if (topics.has('selection') || topics.has('session')) {
      renderList();
    }
    if (topics.has('session')) renderStatus();
    if (topics.has('catalog')) renderCatalog();
  });
}
