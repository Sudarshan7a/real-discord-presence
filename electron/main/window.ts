import fs from 'node:fs';
import path from 'node:path';
import { BrowserWindow } from 'electron';
import type { IpcEventChannel, IpcEventMap } from '../../src/shared/ipc-contract';

export interface WindowLifecycleOptions {
  shouldMinimizeToTray: () => boolean;
  isQuitting: () => boolean;
}

let mainWindow: BrowserWindow | null = null;

export function getAssetPath(filename: string): string {
  const distPath = path.join(__dirname, '..', '..', 'assets', filename);
  if (fs.existsSync(distPath)) return distPath;
  return path.join(process.cwd(), 'assets', filename);
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}

export function createMainWindow(options: WindowLifecycleOptions): BrowserWindow {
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
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  mainWindow.on('close', (e) => {
    if (!options.isQuitting() && options.shouldMinimizeToTray()) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  return mainWindow;
}

export function showMainWindow(options: WindowLifecycleOptions): void {
  if (!mainWindow) {
    createMainWindow(options);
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
