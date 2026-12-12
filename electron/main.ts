import path from 'node:path';
import fs from 'node:fs';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  powerMonitor,
  Tray,
} from 'electron';
import { DiscordGameCatalog } from '../src/games/discord-catalog';
import { LibraryStore } from '../src/games/library-store';
import { PresenceManager } from '../src/core/presence-manager';
import {
  ActivityPreset,
  AppSettings,
  CatalogGame,
  SavedGame,
  SessionSnapshot,
  TurnOnOptions,
  UpdateActivityOptions,
} from '../src/shared/types';

// Single instance lock prevents duplicate launchers fighting over Discord IPC
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let store: LibraryStore;
let catalog: DiscordGameCatalog;
let presence: PresenceManager;

function getAssetPath(filename: string): string {
  const distPath = path.join(__dirname, '..', 'assets', filename);
  if (fs.existsSync(distPath)) return distPath;
  return path.join(__dirname, '..', '..', 'assets', filename);
}

function createWindow(): void {
  const iconPath = getAssetPath('icon.png');
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 980,
    minHeight: 640,
    title: 'Game Presence Launcher',
    backgroundColor: '#0e1014',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.on('close', (e) => {
    if (!isQuitting && store.getSettings().minimizeToTray) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function showMainWindow(): void {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function rebuildTrayMenu(): void {
  if (!tray) return;

  const snap = presence.getSnapshot();
  const visibleGames = store.getGames(false).filter((g) => g.clientId).slice(0, 10);

  const statusLabel =
    snap.status === 'active' && snap.activeGameName
      ? `Playing: ${snap.activeGameName}`
      : snap.status === 'reconnecting'
        ? 'Status: Reconnecting to Discord...'
        : 'Status: Idle';

  const quickSwitchItems: Electron.MenuItemConstructorOptions[] =
    visibleGames.length > 0
      ? visibleGames.map((g) => ({
          label: g.name,
          type: 'radio' as const,
          checked: snap.activeGameId === g.id && snap.status === 'active',
          click: () => {
            presence.turnOn({ gameId: g.id }).catch(() => {});
          },
        }))
      : [{ label: 'No resolved games yet', enabled: false }];

  const menu = Menu.buildFromTemplate([
    { label: statusLabel, enabled: false },
    { type: 'separator' },
    { label: 'Quick Launch Game', submenu: quickSwitchItems },
    {
      label: 'Turn Off Presence',
      enabled: snap.activeGameId !== null,
      click: () => {
        presence.turnOff().catch(() => {});
      },
    },
    { type: 'separator' },
    { label: 'Open Launcher', click: () => showMainWindow() },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setToolTip(`Game Presence Launcher — ${statusLabel}`);
  tray.setContextMenu(menu);
}

function setupTray(): void {
  const trayPath = getAssetPath('tray-icon.png');
  const image = fs.existsSync(trayPath)
    ? nativeImage.createFromPath(trayPath)
    : nativeImage.createEmpty();

  tray = new Tray(image);
  tray.on('double-click', () => showMainWindow());
  rebuildTrayMenu();
}

function notifyGamesUpdated(): void {
  rebuildTrayMenu();
  mainWindow?.webContents.send('games:updated');
}

function registerIpcHandlers(): void {
  ipcMain.handle('games:list', (_e, includeHidden: boolean) => store.getGames(includeHidden));

  ipcMain.handle('games:addCatalog', (_e, game: CatalogGame) => {
    const saved = store.addFromCatalog(game);
    notifyGamesUpdated();
    return saved;
  });

  ipcMain.handle(
    'games:addCustom',
    (
      _e,
      input: { name: string; clientId: string; iconUrl?: string | null; details?: string; state?: string }
    ) => {
      const saved = store.addCustomGame({ ...input, source: 'custom' });
      notifyGamesUpdated();
      return saved;
    }
  );

  ipcMain.handle('games:update', (_e, id: string, patch: Partial<Omit<SavedGame, 'id'>>) => {
    const updated = store.updateGame(id, patch);
    notifyGamesUpdated();
    return updated;
  });

  ipcMain.handle('games:remove', async (_e, id: string) => {
    if (presence.getSnapshot().activeGameId === id) {
      await presence.turnOff();
    }
    store.removeGame(id);
    notifyGamesUpdated();
  });

  ipcMain.handle('games:addPreset', (_e, gameId: string, preset: Omit<ActivityPreset, 'id'>) => {
    const updated = store.addPreset(gameId, preset);
    notifyGamesUpdated();
    return updated;
  });

  ipcMain.handle('games:removePreset', (_e, gameId: string, presetId: string) => {
    const updated = store.removePreset(gameId, presetId);
    notifyGamesUpdated();
    return updated;
  });

  ipcMain.handle('catalog:search', (_e, query: string) => catalog.search(query, 35));
  ipcMain.handle('catalog:status', () => catalog.getStatus());
  ipcMain.handle('catalog:refresh', async () => {
    const status = await catalog.refresh();
    const resolvedCount = store.resolveFromCatalog(catalog);
    if (resolvedCount > 0) notifyGamesUpdated();
    return { status, resolvedCount };
  });

  ipcMain.handle('presence:get', () => presence.getSnapshot());
  ipcMain.handle('presence:turnOn', (_e, opts: TurnOnOptions) => presence.turnOn(opts));
  ipcMain.handle('presence:update', (_e, opts: UpdateActivityOptions) => presence.updateActivity(opts));
  ipcMain.handle('presence:turnOff', () => presence.turnOff());

  ipcMain.handle('settings:get', () => store.getSettings());
  ipcMain.handle('settings:update', (_e, patch: Partial<AppSettings>) => {
    const updated = store.updateSettings(patch);
    if (patch.startWithWindows !== undefined && app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: updated.startWithWindows });
    }
    return updated;
  });

  ipcMain.handle('diagnostics:logs', () => presence.getLogs());

  ipcMain.handle('library:export', async () => {
    if (!mainWindow) return { saved: false };
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Game Library',
      defaultPath: 'game-presence-library.json',
      filters: [{ name: 'JSON Files', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { saved: false };
    fs.writeFileSync(result.filePath, store.exportJson(), 'utf8');
    return { saved: true, path: result.filePath };
  });

  ipcMain.handle('library:import', async () => {
    if (!mainWindow) return { imported: false, added: 0, updated: 0 };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Import Game Library',
      filters: [{ name: 'JSON Files', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (result.canceled || !result.filePaths[0]) {
      return { imported: false, added: 0, updated: 0 };
    }
    const raw = fs.readFileSync(result.filePaths[0], 'utf8');
    const counts = store.importJson(raw);
    notifyGamesUpdated();
    return { imported: true, ...counts };
  });
}

app.on('second-instance', () => {
  showMainWindow();
});

if (gotLock) app.whenReady().then(async () => {
  const userDataDir = app.getPath('userData');
  store = new LibraryStore(userDataDir);
  catalog = new DiscordGameCatalog(userDataDir);
  presence = new PresenceManager(store);

  presence.on('change', (snapshot: SessionSnapshot) => {
    rebuildTrayMenu();
    mainWindow?.webContents.send('presence:changed', snapshot);
  });

  powerMonitor.on('resume', () => {
    presence.handleSystemResume();
  });

  registerIpcHandlers();
  createWindow();
  setupTray();

  // Load Discord's official 19,000+ game catalog in background and auto-resolve starter games
  catalog
    .init()
    .then(() => {
      const resolved = store.resolveFromCatalog(catalog);
      if (resolved > 0) notifyGamesUpdated();
    })
    .catch(() => {});
});

app.on('before-quit', async (e) => {
  if (!isQuitting) {
    isQuitting = true;
    if (presence && presence.getSnapshot().activeGameId) {
      e.preventDefault();
      await presence.turnOff().catch(() => {});
      app.quit();
    }
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !store?.getSettings().minimizeToTray) {
    isQuitting = true;
    app.quit();
  }
});
