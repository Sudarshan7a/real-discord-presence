import { mountActivityStageComposer } from './components/activity-stage-composer';
import { mountAddGameModal } from './components/add-game-modal';
import { mountCommandPaletteV2 } from './components/command-palette-v2';
import { mountDiagnosticsDrawer } from './components/diagnostics-drawer';
import { mountDualLibraryView } from './components/dual-library-view';
import { mountDualLivePreview } from './components/dual-live-preview';
import { mountEditGameModal } from './components/edit-game-modal';
import { mountEditor } from './components/editor';
import { mountLiveDetectionBar } from './components/live-detection-bar';
import { mountMiniModeView } from './components/mini-mode-view';
import { mountRoiCalibrationStudio } from './components/roi-calibration-studio';
import { mountSessionFlowTimeline } from './components/session-flow-timeline';
import { mountSettingsPanel } from './components/settings-panel';
import { mountSetupWizardsPanel } from './components/setup-wizards-panel';
import { mountSidebar } from './components/sidebar';
import { RendererStore } from './state/store';

async function bootstrap(): Promise<void> {
  const store = new RendererStore();

  const addModal = mountAddGameModal(store);
  const editModal = mountEditGameModal(store);
  const palette = mountCommandPaletteV2(store, { onOpenAddModal: addModal.open });

  mountSidebar(store, {
    onOpenAddModal: addModal.open,
    onOpenCommandPalette: palette.open,
  });
  const miniMode = mountMiniModeView(store);
  mountLiveDetectionBar(store, { onEnterMiniMode: miniMode.enterMiniMode });
  mountDualLibraryView(store);
  mountActivityStageComposer(store);
  mountSessionFlowTimeline(store);
  mountRoiCalibrationStudio(store);
  mountEditor(store, { onOpenEditModal: editModal.open });
  mountDualLivePreview(store);
  mountSettingsPanel(store);
  mountSetupWizardsPanel(store);
  mountDiagnosticsDrawer(store);

  window.presenceApi.onSessionChange((snap) => {
    store.setSession(snap);
  });

  window.presenceApi.onArbitratorChange((snap) => {
    store.setArbitrator(snap);
  });

  window.presenceApi.onGamesUpdated(async () => {
    const games = await window.presenceApi.getGames(true);
    store.setGames(games);
  });

  const [settings, games, session, catalogStatus, smallBadges, packs, arbitrator] = await Promise.all([
    window.presenceApi.getSettings(),
    window.presenceApi.getGames(true),
    window.presenceApi.getSession(),
    window.presenceApi.getCatalogStatus(),
    window.presenceApi.getSmallBadges(),
    window.presenceApi.listPacks().catch(() => []),
    window.presenceApi.getArbitratorState().catch(() => null),
  ]);

  store.settings = settings;
  store.catalogStatus = catalogStatus;
  store.smallBadges = smallBadges;
  if (arbitrator) store.arbitrator = arbitrator;
  store.emit('settings', 'catalog', 'arbitrator');
  store.setPacks(packs);
  store.setGames(games);
  store.setSession(session);
}

void bootstrap();
