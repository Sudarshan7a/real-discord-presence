import type { RendererStore } from '../state/store';
import type { DetectionCluster, GameActivityPack, SocialValuePillar } from '../types';
import { ICONS, makeIcon, renderIconButtonContent } from '../utils/icons';
import { animateStaggerItems, enableAutoAnimate } from '../utils/motion';
import { createPillarBadge } from './activity-stage-composer';

const CLUSTERS: Array<{ id: 'all' | DetectionCluster; label: string }> = [
  { id: 'all', label: 'All Clusters' },
  { id: 'A_LOCAL_API', label: 'Cluster A (Local API)' },
  { id: 'B_LOG_TAIL', label: 'Cluster B (Logs)' },
  { id: 'C_WINDOW_MOD', label: 'Cluster C (Window/Mod)' },
  { id: 'D_PASSIVE_OCR', label: 'Cluster D (Vision)' },
  { id: 'E_MANUAL_FLOW', label: 'Manual Flow' },
];

const PILLARS: Array<'all' | SocialValuePillar> = ['all', 'Flex', 'LFG', 'Discovery', 'Drama', 'Vibe'];

function packMatchesFilters(
  pack: GameActivityPack,
  query: string,
  genre: string,
  cluster: 'all' | DetectionCluster,
  pillar: 'all' | SocialValuePillar
): boolean {
  if (genre !== 'all' && pack.genre !== genre) return false;
  if (cluster !== 'all' && pack.primaryCluster !== cluster) return false;
  if (pillar !== 'all' && !pack.activities.some((a) => a.socialPillars.includes(pillar))) return false;
  if (!query) return true;
  const hay = [
    pack.title,
    pack.gameId,
    pack.genre,
    ...(pack.aliases?.cn ?? []),
    ...(pack.aliases?.short ?? []),
  ]
    .join(' ')
    .toLowerCase();
  return hay.includes(query);
}

export function mountDualLibraryView(store: RendererStore): void {
  const toggleBtn = document.getElementById('btn-toggle-library-view') as HTMLButtonElement;
  const gridPanel = document.getElementById('dual-library-grid-panel') as HTMLElement;
  const editorPanel = document.getElementById('editor-panel') as HTMLElement;
  const emptyEl = document.getElementById('empty-selection') as HTMLElement;
  if (!toggleBtn || !gridPanel) return;

  let query = '';
  let genre = 'all';
  let cluster: 'all' | DetectionCluster = 'all';
  let pillar: 'all' | SocialValuePillar = 'all';

  function updateToggleIcon(): void {
    const isGrid = store.libraryViewMode === 'grid';
    renderIconButtonContent(
      toggleBtn,
      isGrid ? ICONS.List : ICONS.LayoutGrid,
      isGrid ? 'Rail' : 'Grid',
      13
    );
    toggleBtn.classList.toggle('active', isGrid);
  }

  toggleBtn.addEventListener('click', () => {
    store.setLibraryViewMode(store.libraryViewMode === 'grid' ? 'sidebar' : 'grid');
  });

  async function selectPackCard(pack: GameActivityPack): Promise<void> {
    try {
      const saved = await window.presenceApi.selectPackIntoLibrary(pack.gameId);
      const games = await window.presenceApi.getGames(true);
      store.setGames(games);
      store.setLibraryViewMode('sidebar');
      store.selectGame(saved.id);
    } catch (err) {
      console.error('Failed to select V3 pack:', err);
    }
  }

  function render(): void {
    updateToggleIcon();
    const isGrid = store.libraryViewMode === 'grid';
    gridPanel.classList.toggle('hidden', !isGrid);
    if (isGrid) {
      editorPanel.classList.add('hidden');
      emptyEl.classList.add('hidden');
    } else {
      const hasGame = Boolean(store.getSelectedGame());
      editorPanel.classList.toggle('hidden', !hasGame);
      emptyEl.classList.toggle('hidden', hasGame);
      return;
    }

    gridPanel.textContent = '';

    // Filter toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'grid-toolbar';

    const titleRow = document.createElement('div');
    titleRow.className = 'grid-header-row';
    const heading = document.createElement('div');
    heading.className = 'stage-title-wrap';
    heading.appendChild(makeIcon(ICONS.LayoutGrid, 16));
    const h2 = document.createElement('h2');
    h2.className = 'grid-title';
    h2.textContent = `Cover-Art Game Launcher (${store.packs.length} V3 Packs)`;
    heading.appendChild(h2);
    titleRow.appendChild(heading);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn-ghost btn-sm';
    renderIconButtonContent(closeBtn, ICONS.List, 'Back to Composer', 13);
    closeBtn.addEventListener('click', () => store.setLibraryViewMode('sidebar'));
    titleRow.appendChild(closeBtn);
    toolbar.appendChild(titleRow);

    const controlsRow = document.createElement('div');
    controlsRow.className = 'grid-controls-row';

    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.placeholder = 'Filter by title, alias, or genre...';
    searchInput.value = query;
    searchInput.addEventListener('input', () => {
      query = searchInput.value.trim().toLowerCase();
      renderCardsOnly(cardsGrid);
    });
    controlsRow.appendChild(searchInput);

    const genres = [...new Set(store.packs.map((p) => p.genre ?? 'general'))].sort();
    const genreSel = document.createElement('select');
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'All Genres';
    genreSel.appendChild(allOpt);
    for (const g of genres) {
      const opt = document.createElement('option');
      opt.value = g;
      opt.textContent = g;
      opt.selected = genre === g;
      genreSel.appendChild(opt);
    }
    genreSel.addEventListener('change', () => {
      genre = genreSel.value;
      renderCardsOnly(cardsGrid);
    });
    controlsRow.appendChild(genreSel);

    const clusterSel = document.createElement('select');
    for (const c of CLUSTERS) {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.label;
      opt.selected = cluster === c.id;
      clusterSel.appendChild(opt);
    }
    clusterSel.addEventListener('change', () => {
      cluster = clusterSel.value as 'all' | DetectionCluster;
      renderCardsOnly(cardsGrid);
    });
    controlsRow.appendChild(clusterSel);
    toolbar.appendChild(controlsRow);

    const pillarRow = document.createElement('div');
    pillarRow.className = 'filter-chips';
    for (const p of PILLARS) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `filter-chip${pillar === p ? ' active' : ''}`;
      chip.textContent = p === 'all' ? 'All Pillars' : p;
      chip.addEventListener('click', () => {
        pillar = p;
        render();
      });
      pillarRow.appendChild(chip);
    }
    toolbar.appendChild(pillarRow);
    gridPanel.appendChild(toolbar);

    const cardsGrid = document.createElement('div');
    cardsGrid.className = 'cover-art-grid';
    enableAutoAnimate(cardsGrid, 180);
    renderCardsOnly(cardsGrid);
    gridPanel.appendChild(cardsGrid);
  }

  function renderCardsOnly(cardsGrid: HTMLElement): void {
    cardsGrid.textContent = '';
    const filtered = store.packs.filter((p) => packMatchesFilters(p, query, genre, cluster, pillar));
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-list-hint';
      empty.textContent = 'No V3 packs match your current filters.';
      cardsGrid.appendChild(empty);
      return;
    }

    const activeClientId = store.getSelectedGame()?.clientId;
    const cardEls: HTMLElement[] = [];

    for (const pack of filtered) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `cover-pack-card${activeClientId === pack.discordAppId ? ' active' : ''}`;

      const artTop = document.createElement('div');
      artTop.className = 'cover-pack-art';
      const mono = document.createElement('span');
      mono.className = 'cover-pack-mono';
      mono.textContent = pack.title
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0] ?? '')
        .join('')
        .toUpperCase();
      artTop.appendChild(mono);

      const clusterBadge = document.createElement('span');
      clusterBadge.className = 'cluster-pill';
      clusterBadge.textContent = pack.primaryCluster.split('_')[0] ?? 'V3';
      artTop.appendChild(clusterBadge);
      card.appendChild(artTop);

      const body = document.createElement('div');
      body.className = 'cover-pack-body';
      const title = document.createElement('div');
      title.className = 'cover-pack-title';
      title.textContent = pack.title;
      body.appendChild(title);

      const meta = document.createElement('div');
      meta.className = 'cover-pack-meta';
      meta.textContent = `${pack.genre ?? 'general'} · ${pack.activities.length} stages`;
      body.appendChild(meta);

      const pillars = new Set<SocialValuePillar>();
      for (const act of pack.activities) {
        for (const pil of act.socialPillars) pillars.add(pil);
      }
      const pRow = document.createElement('div');
      pRow.className = 'pillar-row';
      for (const pil of [...pillars].slice(0, 3)) {
        pRow.appendChild(createPillarBadge(pil));
      }
      body.appendChild(pRow);
      card.appendChild(body);

      card.addEventListener('click', () => void selectPackCard(pack));
      cardsGrid.appendChild(card);
      cardEls.push(card);
    }
    animateStaggerItems(cardEls.slice(0, 18));
  }

  store.subscribe((topics) => {
    if (topics.has('packs') || topics.has('selection')) {
      render();
    }
  });
}
