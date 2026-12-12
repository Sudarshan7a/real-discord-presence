import { app, powerMonitor } from 'electron';
import { StructuredLogger } from '../../src/core/logger';
import { PresenceManager } from '../../src/core/presence-manager';
import { AssetInspector } from '../../src/games/asset-inspector';
import { DiscordGameCatalog } from '../../src/games/discord-catalog';
import { LibraryStore } from '../../src/games/library-store';
import type { SessionSnapshot } from '../../src/shared/types';
import { HotkeyManager } from './hotkeys';
import { registerIpcHandlers } from './ipc-handlers';
import { TrayController } from './tray';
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
  app.whenReady().then(async () => {
    const userDataDir = app.getPath('userData');
    logger = new StructuredLogger(userDataDir);
    logger.info('main', 'Application starting', {
      version: app.getVersion(),
      userDataDir,
    });

    store = new LibraryStore(userDataDir, logger);
    catalog = new DiscordGameCatalog(userDataDir);
    assetInspector = new AssetInspector();
    presence = new PresenceManager(store);
    hotkeys = new HotkeyManager(store, presence, logger);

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

    createMainWindow(windowOptions);
    trayController.setup();
    hotkeys.applyFromSettings();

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
