import path from 'node:path';
import { app, powerMonitor } from 'electron';
import { StructuredLogger } from '../../src/core/logger';
import { PackRegistry } from '../../src/core/pack-registry';
import { PresenceManager } from '../../src/core/presence-manager';
import { PriorityArbitrator } from '../../src/core/priority-arbitrator';
import { V3RuntimeCoordinator } from '../../src/core/v3-runtime-coordinator';
import { VisionSupervisor } from '../../src/detectors/cluster-d/vision-supervisor';
import { AssetInspector } from '../../src/games/asset-inspector';
import { DiscordGameCatalog } from '../../src/games/discord-catalog';
import { LibraryStore } from '../../src/games/library-store';
import type { SessionSnapshot } from '../../src/shared/types';
import { HotkeyManager } from './hotkeys';
import { registerIpcHandlers } from './ipc-handlers';
import { TrayController } from './tray';
import { registerV3IpcHandlers, resolvePacksRoot } from './v3-ipc-handlers';
import {
  createMainWindow,
  getMainWindow,
  sendToRenderer,
  showMainWindow,
  type WindowLifecycleOptions,
} from './window';

// Single instance lock prevents duplicate launchers fighting over Discord IPC
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let isQuitting = false;
let store: LibraryStore;
let catalog: DiscordGameCatalog;
let assetInspector: AssetInspector;
let presence: PresenceManager;
let hotkeys: HotkeyManager;
let logger: StructuredLogger;
let trayController: TrayController;
let v3Coordinator: V3RuntimeCoordinator | null = null;
let automationTimer: NodeJS.Timeout | null = null;

const windowOptions: WindowLifecycleOptions = {
  shouldMinimizeToTray: () => store?.getSettings().minimizeToTray ?? true,
  isQuitting: () => isQuitting,
};

function notifyGamesUpdated(): void {
  trayController?.rebuildMenu();
  sendToRenderer('games:updated');
}

app.on('second-instance', () => {
  showMainWindow(windowOptions);
});

if (gotLock) {
  process.on('uncaughtException', (err) => {
    logger?.error('main', 'Uncaught exception', { message: err.message, stack: err.stack });
  });
  process.on('unhandledRejection', (reason) => {
    logger?.error('main', 'Unhandled promise rejection', {
      reason: reason instanceof Error ? reason.message : String(reason),
    });
  });

  app.whenReady().then(async () => {
    const userDataDir = app.getPath('userData');
    logger = new StructuredLogger(userDataDir, { maxBuffer: 500, maxFileBytes: 5 * 1024 * 1024 });
    logger.info('main', 'Application starting', {
      version: app.getVersion(),
      userDataDir,
    });

    store = new LibraryStore(userDataDir, logger);
    catalog = new DiscordGameCatalog(userDataDir);
    assetInspector = new AssetInspector();
    presence = new PresenceManager(store, { logger });
    hotkeys = new HotkeyManager(store, presence, logger);

    const packsRoot = resolvePacksRoot(app.getAppPath(), app.isPackaged, process.resourcesPath);
    const packRegistry = new PackRegistry({
      curatedPacksDir: path.join(packsRoot, 'core'),
      expansionPacksDir: path.join(packsRoot, 'expansion'),
      archetypesDir: path.join(packsRoot, 'archetypes'),
      userPacksDir: path.join(userDataDir, 'packs'),
      logger,
    });
    for (const bundle of [
      'fps-shooters',
      'extraction-coop',
      'sandbox-social',
      'moba-strategy',
      'rpg-mmo-gacha',
      'crime-racing-sports',
    ]) {
      packRegistry.loadCategoryBundle(bundle);
    }

    const arbitrator = new PriorityArbitrator({
      onPublishIpc: (payload, arbState) => v3Coordinator?.handleArbitratorPublish(payload, arbState),
      onClearIpc: () => v3Coordinator?.handleArbitratorClear(),
      onChange: (snap) => sendToRenderer('arbitrator:changed', snap),
    });

    const sidecarExePath = app.isPackaged
      ? path.join(process.resourcesPath, 'sidecar', 'presence-vision-sidecar.exe')
      : path.join(app.getAppPath(), 'sidecar', 'presence-vision-sidecar', 'target', 'release', 'presence-vision-sidecar.exe');
    const visionSupervisor = new VisionSupervisor({
      sidecarPath: sidecarExePath,
      userPacksDir: path.join(userDataDir, 'packs'),
      arbitrator,
      onStatusChange: (status) => {
        logger.info('vision', 'Vision sidecar status update', { ...status });
      },
    });

    v3Coordinator = new V3RuntimeCoordinator({
      store,
      catalog,
      packRegistry,
      arbitrator,
      presence,
      visionSupervisor,
      logger,
      userPacksDir: path.join(userDataDir, 'packs'),
      roiPacksPath: path.join(packsRoot, 'roi', 'core-cluster-d-rois.json'),
      onPacksReloaded: () => notifyGamesUpdated(),
      onGamesUpdated: () => notifyGamesUpdated(),
    });

    trayController = new TrayController({
      store,
      presence,
      onShowWindow: () => showMainWindow(windowOptions),
      onQuit: () => {
        isQuitting = true;
        app.quit();
      },
    });

    presence.on('change', (snapshot: SessionSnapshot) => {
      trayController.rebuildMenu();
      sendToRenderer('presence:changed', snapshot);
    });

    powerMonitor.on('resume', () => {
      logger.info('main', 'System resumed from sleep');
      presence.handleSystemResume();
    });

    registerIpcHandlers({
      store,
      catalog,
      assetInspector,
      presence,
      hotkeys,
      logger,
      getMainWindow,
      notifyGamesUpdated,
    });
    registerV3IpcHandlers({
      store,
      catalog,
      packRegistry,
      arbitrator,
      visionSupervisor,
      logger,
      getMainWindow,
      notifyGamesUpdated,
    });

    createMainWindow(windowOptions);
    trayController.setup();
    hotkeys.applyFromSettings();
    await v3Coordinator.start();

    const startupSettings = store.getSettings();
    if (startupSettings.startupBehavior === 'resume_last' && startupSettings.lastActiveGameId) {
      const targetId = startupSettings.lastActiveGameId;
      const resumeTimer = setTimeout(() => {
        if (!isQuitting && store.getById(targetId)?.clientId) {
          logger.info('main', 'Auto-resuming last active game after startup delay', { targetId });
          presence.turnOn({ gameId: targetId }).catch(() => {});
        }
      }, 3000);
      resumeTimer.unref();
    }

    automationTimer = setInterval(() => {
      const idleSeconds = powerMonitor.getSystemIdleTime();
      presence.evaluateAutomation(new Date(), idleSeconds).catch(() => {});
    }, 30_000);
    automationTimer.unref();

    // Load Discord's official 19,000+ game catalog in background and auto-resolve starter games
    catalog
      .init()
      .then(() => {
        const resolved = store.resolveFromCatalog(catalog);
        if (resolved > 0) {
          logger.info('catalog', 'Auto-resolved starter games from catalog', { resolved });
          notifyGamesUpdated();
        }
      })
      .catch((err) => {
        logger.warn('catalog', 'Background catalog initialization failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
  });
}

app.on('before-quit', async (e) => {
  if (!isQuitting) {
    isQuitting = true;
    if (automationTimer) {
      clearInterval(automationTimer);
      automationTimer = null;
    }
    await v3Coordinator?.dispose().catch(() => {});
    logger?.info('main', 'Application shutting down');
    if (presence && presence.getSnapshot().activeGameId) {
      e.preventDefault();
      await presence.turnOff().catch(() => {});
      app.quit();
    }
  }
});

app.on('will-quit', () => {
  hotkeys?.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !store?.getSettings().minimizeToTray) {
    isQuitting = true;
    app.quit();
  }
});
