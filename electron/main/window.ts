import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, screen, type Rectangle } from 'electron';
import type { IpcEventChannel, IpcEventMap } from '../../src/shared/ipc-contract';

export interface WindowLifecycleOptions {
  shouldMinimizeToTray: () => boolean;
  isQuitting: () => boolean;
  traySleepGraceMs?: number;
  onWindowDestroyed?: () => void;
}

interface MiniModeState {
  x?: number;
  y?: number;
  alwaysOnTop?: boolean;
}

const DEFAULT_TRAY_SLEEP_GRACE_MS = 15_000;

let mainWindow: BrowserWindow | null = null;
let isMiniMode = false;
let savedFullBounds: Rectangle | null = null;
let savedWasMaximized = false;
let sleepTimer: NodeJS.Timeout | null = null;

export function cancelTraySleepTimer(): void {
  if (sleepTimer) {
    clearTimeout(sleepTimer);
    sleepTimer = null;
  }
}

function getMiniStatePath(): string {
  return path.join(app.getPath('userData'), 'mini-mode.json');
}

function loadMiniState(): MiniModeState {
  try {
    const raw = fs.readFileSync(getMiniStatePath(), 'utf8');
    return JSON.parse(raw) as MiniModeState;
  } catch {
    return {};
  }
}

function saveMiniState(patch: Partial<MiniModeState>): void {
  try {
    const next = { ...loadMiniState(), ...patch };
    fs.writeFileSync(getMiniStatePath(), JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // Best-effort bounds persistence
  }
}

export function clampRectToScreen(rect: Rectangle): Rectangle {
  const display = screen.getDisplayMatching(rect);
  const wa = display.workArea;
  const width = Math.min(rect.width, wa.width);
  const height = Math.min(rect.height, wa.height);
  const x = Math.max(wa.x, Math.min(rect.x, wa.x + wa.width - width));
  const y = Math.max(wa.y, Math.min(rect.y, wa.y + wa.height - height));
  return { x, y, width, height };
}

export function setMiniMode(enabled: boolean): { miniMode: boolean } {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { miniMode: false };
  }
  if (enabled === isMiniMode) {
    return { miniMode: isMiniMode };
  }

  if (enabled) {
    savedWasMaximized = mainWindow.isMaximized();
    if (savedWasMaximized) mainWindow.unmaximize();
    savedFullBounds = mainWindow.getBounds();

    const mini = loadMiniState();
    const targetRect = clampRectToScreen({
      x: mini.x ?? savedFullBounds.x + Math.max(0, savedFullBounds.width - 360),
      y: mini.y ?? savedFullBounds.y + 40,
      width: 360,
      height: 210,
    });

    mainWindow.setMinimumSize(360, 210);
    mainWindow.setResizable(false);
    mainWindow.setBounds(targetRect);
    if (mini.alwaysOnTop) {
      mainWindow.setAlwaysOnTop(true, 'floating');
    }
    isMiniMode = true;
  } else {
    const currentBounds = mainWindow.getBounds();
    saveMiniState({ x: currentBounds.x, y: currentBounds.y });
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setResizable(true);
    mainWindow.setMinimumSize(980, 640);
    if (savedFullBounds) {
      mainWindow.setBounds(clampRectToScreen(savedFullBounds));
    } else {
      mainWindow.setSize(1180, 760);
    }
    if (savedWasMaximized) {
      mainWindow.maximize();
    }
    isMiniMode = false;
  }
  return { miniMode: isMiniMode };
}

export function setWindowAlwaysOnTop(alwaysOnTop: boolean): { alwaysOnTop: boolean } {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(alwaysOnTop, alwaysOnTop ? 'floating' : 'normal');
  }
  saveMiniState({ alwaysOnTop });
  return { alwaysOnTop };
}

export function getAssetPath(filename: string): string {
  const distPath = path.join(__dirname, '..', '..', 'assets', filename);
  if (fs.existsSync(distPath)) return distPath;
  return path.join(process.cwd(), 'assets', filename);
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}

export function minimizeMainWindow(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.minimize();
  }
}

export function toggleMaximizeMainWindow(): { maximized: boolean } {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { maximized: false };
  }
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
  return { maximized: mainWindow.isMaximized() };
}

export function closeMainWindow(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.close();
  }
}

export function isMainWindowMaximized(): { maximized: boolean } {
  return {
    maximized: Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isMaximized()),
  };
}

export function createMainWindow(options: WindowLifecycleOptions): BrowserWindow {
  cancelTraySleepTimer();
  const iconPath = getAssetPath('icon.png');
  const initialBounds = savedFullBounds && !isMiniMode ? clampRectToScreen(savedFullBounds) : null;
  mainWindow = new BrowserWindow({
    width: initialBounds?.width ?? 1180,
    height: initialBounds?.height ?? 760,
    ...(initialBounds ? { x: initialBounds.x, y: initialBounds.y } : {}),
    minWidth: 980,
    minHeight: 640,
    frame: false,
    title: 'Game Presence Launcher',
    backgroundColor: '#0e1014',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      sandbox: true,
    },
  });

  if (savedWasMaximized && !isMiniMode) {
    mainWindow.maximize();
  }
  mainWindow.setMenuBarVisibility(false);
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const rendererUrl = !app.isPackaged ? process.env['ELECTRON_RENDERER_URL'] : undefined;
  if (rendererUrl) {
    void mainWindow.loadURL(rendererUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  }

  mainWindow.on('focus', () => sendToRenderer('window:focus-changed', true));
  mainWindow.on('blur', () => sendToRenderer('window:focus-changed', false));
  mainWindow.on('maximize', () => sendToRenderer('window:maximized-changed', true));
  mainWindow.on('unmaximize', () => sendToRenderer('window:maximized-changed', false));
  mainWindow.on('show', () => cancelTraySleepTimer());
  mainWindow.webContents.on('did-finish-load', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      sendToRenderer('window:focus-changed', mainWindow.isFocused());
      sendToRenderer('window:maximized-changed', mainWindow.isMaximized());
    }
  });

  mainWindow.on('close', (e) => {
    if (!options.isQuitting() && options.shouldMinimizeToTray()) {
      e.preventDefault();
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (!isMiniMode) {
          savedWasMaximized = mainWindow.isMaximized();
          savedFullBounds = savedWasMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
        }
        mainWindow.hide();
        options.onWindowDestroyed?.();
        cancelTraySleepTimer();
        // Zero-Chromium Tray Sleep: destroy BrowserWindow after grace timer so renderer/GPU drop to 0 MB.
        const winRef = mainWindow;
        const graceMs = options.traySleepGraceMs ?? DEFAULT_TRAY_SLEEP_GRACE_MS;
        sleepTimer = setTimeout(() => {
          sleepTimer = null;
          if (!options.isQuitting() && mainWindow === winRef && !winRef.isDestroyed() && !winRef.isVisible()) {
            winRef.destroy();
          }
        }, graceMs);
        sleepTimer.unref();
      }
    }
  });

  mainWindow.on('closed', () => {
    cancelTraySleepTimer();
    mainWindow = null;
    options.onWindowDestroyed?.();
  });

  return mainWindow;
}

export function showMainWindow(options: WindowLifecycleOptions): void {
  cancelTraySleepTimer();
  if (!mainWindow || mainWindow.isDestroyed()) {
    const win = createMainWindow(options);
    if (isMiniMode) {
      isMiniMode = false;
      setMiniMode(true);
    }
    win.show();
    win.focus();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

export function sendToRenderer<C extends IpcEventChannel>(
  channel: C,
  ...args: IpcEventMap[C] extends void ? [] : [IpcEventMap[C]]
): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send(channel, ...args);
}
