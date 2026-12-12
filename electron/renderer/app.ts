import { mountAddGameModal } from './components/add-game-modal';
import { mountCommandPalette } from './components/command-palette';
import { mountDiagnosticsDrawer } from './components/diagnostics-drawer';
import { mountEditGameModal } from './components/edit-game-modal';
import { mountEditor } from './components/editor';
import { mountPreviewCard } from './components/preview-card';
import { mountSettingsPanel } from './components/settings-panel';
import { mountSidebar } from './components/sidebar';
import { RendererStore } from './state/store';

async function bootstrap(): Promise<void> {
  const store = new RendererStore();

  const addModal = mountAddGameModal(store);
  const editModal = mountEditGameModal(store);
  const palette = mountCommandPalette(store, { onOpenAddModal: addModal.open });

  mountSidebar(store, {
    onOpenAddModal: addModal.open,
    onOpenCommandPalette: palette.open,
  });
  mountEditor(store, { onOpenEditModal: editModal.open });
  mountPreviewCard(store);
  mountSettingsPanel(store);
  mountDiagnosticsDrawer(store);

  window.presenceApi.onSessionChange((snap) => {
    store.setSession(snap);
  });

  window.presenceApi.onGamesUpdated(async () => {
    const games = await window.presenceApi.getGames(true);
    store.setGames(games);
  });

  const [settings, games, session, catalogStatus, smallBadges] = await Promise.all([
    window.presenceApi.getSettings(),
    window.presenceApi.getGames(true),
    window.presenceApi.getSession(),
    window.presenceApi.getCatalogStatus(),
    window.presenceApi.getSmallBadges(),
  ]);

  store.settings = settings;
  store.catalogStatus = catalogStatus;
  store.smallBadges = smallBadges;
  store.emit('settings', 'catalog');
  store.setGames(games);
  store.setSession(session);
}

void bootstrap();
