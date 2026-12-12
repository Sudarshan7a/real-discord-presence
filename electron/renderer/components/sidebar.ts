import type { RendererStore } from '../state/store';
import type { SavedGame } from '../types';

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
    catalogBadge.textContent = 'Refreshing catalog...';
    try {
      const res = await window.presenceApi.refreshCatalog();
      store.catalogStatus = res.status;
      store.setGames(await window.presenceApi.getGames(true));
      renderCatalog();
    } catch {
      catalogBadge.textContent = 'Catalog refresh failed';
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

    for (const r of [...regions].slice(0, 4)) {
      chipRow.appendChild(
        makeChip(r, store.filters.region === r, () => {
          store.filters.region = store.filters.region === r ? null : r;
          renderChips();
          renderList();
        })
      );
    }

    for (const t of [...tags].slice(0, 6)) {
      chipRow.appendChild(
        makeChip(t, store.filters.tag === t, () => {
          store.filters.tag = store.filters.tag === t ? null : t;
          renderChips();
          renderList();
        })
      );
    }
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
      empty.className = 'muted-small empty-list-note';
      empty.textContent = 'No games match current filters.';
      listEl.appendChild(empty);
      return;
    }

    for (const game of filtered) {
      listEl.appendChild(buildGameRow(game));
    }
  }

  function buildGameRow(game: SavedGame): HTMLElement {
    const row = document.createElement('button');
    row.type = 'button';
    const isSelected = game.id === store.selectedGameId;
    const isLive =
      store.session?.activeGameId === game.id &&
      (store.session.status === 'active' || store.session.status === 'paused');

    row.className = `game-item${isSelected ? ' selected' : ''}${!game.enabled ? ' dimmed' : ''}`;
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

    if (isLive) {
      const dot = document.createElement('span');
      dot.className = `status-dot ${store.session?.status === 'paused' ? 'paused' : 'live'}`;
      dot.title = store.session?.status === 'paused' ? 'Paused' : 'Live';
      row.appendChild(dot);
    } else if (game.pinned) {
      const pin = document.createElement('span');
      pin.className = 'pin-tag';
      pin.textContent = 'PIN';
      row.appendChild(pin);
    }

    return row;
  }

  function renderStatus(): void {
    const s = store.session;
    if (!s || s.status === 'idle') {
      statusEl.textContent = 'Idle';
    } else if (s.status === 'active') {
      statusEl.textContent = `Live: ${s.activeGameName ?? ''}`;
    } else if (s.status === 'paused') {
      statusEl.textContent = `Paused (${s.pauseReason.replace(/_/g, ' ')})`;
    } else if (s.status === 'reconnecting') {
      statusEl.textContent = 'Reconnecting...';
    } else if (s.status === 'error') {
      statusEl.textContent = 'Discord Error';
    } else {
      statusEl.textContent = 'Connecting...';
    }
  }

  function renderCatalog(): void {
    const st = store.catalogStatus;
    if (!st) return;
    catalogBadge.textContent = st.totalGames > 0
      ? `${st.totalGames.toLocaleString()} catalog games`
      : 'Offline fallback catalog';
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
