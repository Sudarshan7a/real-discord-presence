import path from 'node:path';
import { app, ipcMain, Menu, powerMonitor } from 'electron';
import { StructuredLogger } from '../../src/core/logger';
import { ConsoleBridgeDriver } from '../../src/core/console-bridge-driver';
import { ConsoleBridgeServer } from '../../src/core/console-bridge-server';
import { DossierRegistry } from '../../src/core/dossier-registry';
import { PackRegistry } from '../../src/core/pack-registry';
import { PresenceManager } from '../../src/core/presence-manager';
import { PriorityArbitrator } from '../../src/core/priority-arbitrator';
import { StubProcessManager } from '../../src/core/stub-process-manager';
import { registerPriorityRegistryIpc } from '../../src/main/ipc-priority-registry';
import {
  DEFAULT_PRIORITY_REGISTRY_CONFIG,
  type BridgeStoreHookStatus,
  type PriorityRegistryDiagnostics,
  type RegisteredGamesSyncResult,
} from '../../src/native-engine/priority-registry-types';
import { V3RuntimeCoordinator } from '../../src/core/v3-runtime-coordinator';
import { VisionSupervisor } from '../../src/detectors/cluster-d/vision-supervisor';
import { AssetInspector } from '../../src/games/asset-inspector';
import { DiscordGameCatalog } from '../../src/games/discord-catalog';
import { LibraryStore } from '../../src/games/library-store';
import type { SessionSnapshot } from '../../src/shared/types';
import { FusionOrchestrator } from '../../src/v4/fusion-orchestrator';
import { AudioAutomationCoordinator } from '../../src/v4/audio/audio-automation-coordinator';
import { WasapiSidecarClient } from '../../src/v4/audio/wasapi-sidecar-client';
import { TelemetryBus } from '../../src/v4/telemetry-bus';
import { VisionSupervisorV2 } from '../../src/v4/vision-supervisor-v2';
import { HotkeyManager } from './hotkeys';
import { createVoiceBridgePort, registerAudioIpcHandlers } from './ipc-audio-handlers';
import { registerIpcHandlers } from './ipc-handlers';
import { registerLinksIpcHandlers } from './ipc-links-handlers';
import { createPresenceBridgeAdapter, registerBridgeIpcHandlers, toBridgeStatusSummary } from './ipc-bridge-handlers';
import { registerStubIpcHandlers } from './ipc-stub-handlers';
import { registerV4IpcHandlers } from './ipc-v4-handlers';
import { TrayController } from './tray';
import { registerV3IpcHandlers, resolvePacksRoot } from './v3-ipc-handlers';
import {
  cancelTraySleepTimer,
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
let bridgeServer: ConsoleBridgeServer | null = null;
let bridgeDriver: ConsoleBridgeDriver | null = null;
let audioCoordinator: AudioAutomationCoordinator | null = null;
let automationTimer: NodeJS.Timeout | null = null;
let unsubscribeV4Inspector: (() => void) | null = null;
let priorityRegistryIpc: ReturnType<typeof registerPriorityRegistryIpc> | null = null;

const windowOptions: WindowLifecycleOptions = {
  shouldMinimizeToTray: () => store?.getSettings().minimizeToTray ?? true,
  isQuitting: () => isQuitting,
  onWindowDestroyed: () => unsubscribeV4Inspector?.(),
};

function notifyGamesUpdated(): void {
  trayController?.rebuildMenu();
  sendToRenderer('games:updated');
}

app.on('second-instance', () => {
  showMainWindow(windowOptions);
});

if (gotLock) {
  app.setAppUserModelId('com.sudarshan.gamepresenceemulator');
  process.on('uncaughtException', (err) => {
    logger?.error('main', 'Uncaught exception', { message: err.message, stack: err.stack });
  });
  process.on('unhandledRejection', (reason) => {
    logger?.error('main', 'Unhandled promise rejection', {
      reason: reason instanceof Error ? reason.message : String(reason),
    });
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    const userDataDir = app.getPath('userData');
    logger = new StructuredLogger(userDataDir, { maxBuffer: 500, maxFileBytes: 5 * 1024 * 1024 });
    logger.info('main', 'Application starting', {
      version: app.getVersion(),
      userDataDir,
    });

    store = new LibraryStore(userDataDir, logger);
    catalog = new DiscordGameCatalog(userDataDir);
    const catalogStatus = catalog.getStatus();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    if (!catalogStatus.updatedAt || Date.now() - catalogStatus.updatedAt > sevenDaysMs) {
      void catalog
        .refresh()
        .then((status) => {
          const resolvedCount = store.resolveFromCatalog(catalog);
          notifyGamesUpdated();
          logger.info('catalog', 'Auto-refreshed Discord catalog', {
            totalGames: status.totalGames,
            resolvedCount,
          });
        })
        .catch((err: unknown) => {
          logger.warn('catalog', 'Auto-refresh of Discord catalog failed', {
            error: err instanceof Error ? err.message : String(err),
          });
        });
    }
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

    const stubBinaryPath = app.isPackaged
      ? path.join(process.resourcesPath, 'sidecar', 'presence-stub.exe')
      : path.join(app.getAppPath(), 'sidecar', 'presence-stub', 'target', 'release', 'presence-stub.exe');
    const stubManager = new StubProcessManager({ stubBinaryPath, userDataDir });
    await stubManager.sweepOrphanedStub();

    const compiledDossiersPath = app.isPackaged
      ? path.join(process.resourcesPath, 'dossiers', 'v4-dossiers.json')
      : path.join(app.getAppPath(), 'src', 'generated', 'v4-dossiers.json');
    const dossierRegistry = DossierRegistry.fromCompiledFile(compiledDossiersPath);

    v3Coordinator = new V3RuntimeCoordinator({
      store,
      catalog,
      packRegistry,
      dossierRegistry,
      arbitrator,
      presence,
      visionSupervisor,
      logger,
      userPacksDir: path.join(userDataDir, 'packs'),
      roiPacksPath: path.join(packsRoot, 'roi', 'core-cluster-d-rois.json'),
      watcherSidecarPath: sidecarExePath,
      stubManager,
      onStubStateChanged: (stubState) => sendToRenderer('stub:stateChanged', stubState),
      onPacksReloaded: () => {
        notifyGamesUpdated();
        sendToRenderer('packs:reloaded');
      },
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
      getStubCoordinator: () => v3Coordinator?.getStubCoordinator() ?? null,
    });
    registerV3IpcHandlers({
      store,
      catalog,
      packRegistry,
      dossierRegistry,
      arbitrator,
      visionSupervisor,
      logger,
      getMainWindow,
      notifyGamesUpdated,
      getStubCoordinator: () => v3Coordinator?.getStubCoordinator() ?? null,
    });

    const telemetryBus = new TelemetryBus(250);
    const fusionOrchestrator = new FusionOrchestrator(telemetryBus);
    const visionSupervisorV2 = new VisionSupervisorV2({ sidecarPath: sidecarExePath });
    const v4Ipc = registerV4IpcHandlers({
      telemetryBus,
      fusionOrchestrator,
      dossierRegistry,
      visionSupervisor,
      visionSupervisorV2,
      packRegistry,
      logger,
    });
    unsubscribeV4Inspector = v4Ipc.unsubscribeInspector;
    registerStubIpcHandlers({
      getStubCoordinator: () => v3Coordinator?.getStubCoordinator() ?? null,
    });

    bridgeServer = new ConsoleBridgeServer();
    bridgeDriver = new ConsoleBridgeDriver(bridgeServer);
    bridgeServer.on('statusChanged', () => sendToRenderer('bridge:stateChanged', toBridgeStatusSummary(bridgeServer!)));
    await bridgeServer.start()
      .then(({ port }) => logger.info('bridge', `ConsoleBridgeServer listening on 127.0.0.1:${port}`))
      .catch((err) => logger.warn('bridge', 'ConsoleBridgeServer start failed', { error: err instanceof Error ? err.message : String(err) }));
    const getPriorityConfig = () =>
      store.getSettings().priorityRegistry ?? DEFAULT_PRIORITY_REGISTRY_CONFIG;
    bridgeServer.setPriorityConfig(getPriorityConfig());
    const getPriorityDiagnostics = (): PriorityRegistryDiagnostics => ({
      activePidSource: bridgeServer?.isConnected() ? 'engine-b' : 'electron',
      activePid: presence.getBoundPid() ?? process.pid,
      storeHooks: (bridgeServer?.getHookStatus() as BridgeStoreHookStatus | null) ?? null,
      lastRegisteredGamesSync:
        (bridgeServer?.getLastRegisteredGamesResult() as RegisteredGamesSyncResult | null) ?? null,
    });
    priorityRegistryIpc = registerPriorityRegistryIpc(ipcMain, {
      getConfig: getPriorityConfig,
      saveConfig: (next) => {
        store.updateSettings({ priorityRegistry: next });
      },
      getDiagnostics: getPriorityDiagnostics,
      onConfigApplied: (next) => {
        bridgeServer?.setPriorityConfig(next);
        priorityRegistryIpc?.broadcastDiagnostics(getPriorityDiagnostics());
      },
      getRendererWebContents: () => getMainWindow()?.webContents ?? null,
    });
    bridgeServer.on('priorityHookStatus', () => {
      priorityRegistryIpc?.broadcastDiagnostics(getPriorityDiagnostics());
    });
    bridgeServer.on('registeredGamesResult', () => {
      priorityRegistryIpc?.broadcastDiagnostics(getPriorityDiagnostics());
    });
    presence.on('change', () => {
      priorityRegistryIpc?.broadcastDiagnostics(getPriorityDiagnostics());
    });
    presence.setNativeBridge(createPresenceBridgeAdapter({ server: bridgeServer, driver: bridgeDriver, catalog, packRegistry, dossierRegistry }));
    registerBridgeIpcHandlers({
      bridgeServer,
      getPriorityConfig,
    });

    const audioSidecarExePath = app.isPackaged
      ? path.join(process.resourcesPath, 'sidecar', 'presence-audio-sidecar.exe')
      : path.join(app.getAppPath(), 'sidecar', 'bin', 'presence-audio-sidecar.exe');
    audioCoordinator = new AudioAutomationCoordinator({
      wasapiClient: new WasapiSidecarClient({ binaryPath: audioSidecarExePath }),
      bridgePort: createVoiceBridgePort(bridgeServer),
    });
    v3Coordinator.setFocusSignalListener((sig) => audioCoordinator?.ingestFocusSignal(sig));
    registerAudioIpcHandlers({ coordinator: audioCoordinator, bridgeServer });
    registerLinksIpcHandlers({ presence });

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
    cancelTraySleepTimer();
    unsubscribeV4Inspector?.();
    catalog?.flushCacheNow();
    if (automationTimer) {
      clearInterval(automationTimer);
      automationTimer = null;
    }
    await v3Coordinator?.shutdown().catch(() => {});
    await audioCoordinator?.shutdown().catch(() => {});
    await bridgeDriver?.stop().catch(() => {});
    await bridgeServer?.stop().catch(() => {});
    priorityRegistryIpc?.dispose();
    priorityRegistryIpc = null;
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
