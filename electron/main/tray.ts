import fs from 'node:fs';
import { Menu, nativeImage, type NativeImage, Tray } from 'electron';
import type { PresenceManager } from '../../src/core/presence-manager';
import type { LibraryStore } from '../../src/games/library-store';
import type { SessionSnapshot } from '../../src/shared/types';
import { getAssetPath } from './window';

export interface TrayDependencies {
  store: LibraryStore;
  presence: PresenceManager;
  onShowWindow: () => void;
  onQuit: () => void;
}

type TrayStateKey = 'idle' | 'active' | 'reconnecting' | 'paused' | 'error';

const TRAY_ICON_FILES: Record<TrayStateKey, string> = {
  idle: 'tray-idle.png',
  active: 'tray-active.png',
  reconnecting: 'tray-reconnecting.png',
  paused: 'tray-paused.png',
  error: 'tray-error.png',
};

function loadTrayImage(filename: string): NativeImage {
  const filePath = getAssetPath(filename);
  if (fs.existsSync(filePath)) {
    return nativeImage.createFromPath(filePath);
  }
  const fallback = getAssetPath('tray-icon.png');
  return fs.existsSync(fallback) ? nativeImage.createFromPath(fallback) : nativeImage.createEmpty();
}

function resolveTrayStateKey(snap: SessionSnapshot): TrayStateKey {
  if (snap.status === 'active') return 'active';
  if (snap.status === 'connecting' || snap.status === 'reconnecting') return 'reconnecting';
  if (snap.status === 'paused') return 'paused';
  if (snap.status === 'error') return 'error';
  return 'idle';
}

export class TrayController {
  private tray: Tray | null = null;
  private icons: Record<TrayStateKey, NativeImage> | null = null;
  private lastIconKey: TrayStateKey | null = null;

  constructor(private readonly deps: TrayDependencies) {}

  public setup(): void {
    this.icons = {
      idle: loadTrayImage(TRAY_ICON_FILES.idle),
      active: loadTrayImage(TRAY_ICON_FILES.active),
      reconnecting: loadTrayImage(TRAY_ICON_FILES.reconnecting),
      paused: loadTrayImage(TRAY_ICON_FILES.paused),
      error: loadTrayImage(TRAY_ICON_FILES.error),
    };

    this.tray = new Tray(this.icons.idle);
    this.lastIconKey = 'idle';
    this.tray.on('double-click', () => this.deps.onShowWindow());
    this.rebuildMenu();
  }

  public rebuildMenu(): void {
    if (!this.tray) return;

    const snap = this.deps.presence.getSnapshot();
    const stateKey = resolveTrayStateKey(snap);
    if (this.icons && this.lastIconKey !== stateKey) {
      this.tray.setImage(this.icons[stateKey]);
      this.lastIconKey = stateKey;
    }

    const visibleGames = this.deps.store
      .getGames(false)
      .filter((g) => g.clientId)
      .slice(0, 10);

    const pipeStr = snap.pipeIndex >= 0 ? `discord-ipc-${snap.pipeIndex}` : 'no pipe';
    const userStr = snap.discordUser ? ` • ${snap.discordUser}` : '';
    const statusLabel =
      snap.status === 'active' && snap.activeGameName
        ? `Playing ${snap.activeGameName} (${pipeStr})`
        : snap.status === 'paused'
          ? `Paused (${snap.pauseReason.replace(/_/g, ' ')})`
          : snap.status === 'reconnecting' || snap.status === 'connecting'
            ? 'Reconnecting to Discord...'
            : snap.status === 'error'
              ? 'Discord Error — click to view'
              : 'Idle';

    const quickSwitchItems: Electron.MenuItemConstructorOptions[] =
      visibleGames.length > 0
        ? visibleGames.map((g) => ({
            label: g.name,
            type: 'radio' as const,
            checked: snap.activeGameId === g.id && snap.status === 'active',
            click: () => {
              this.deps.presence.turnOn({ gameId: g.id }).catch(() => {});
            },
          }))
        : [{ label: 'No resolved games yet', enabled: false }];

    const menu = Menu.buildFromTemplate([
      { label: `${statusLabel}${userStr}`, enabled: false },
      { type: 'separator' },
      { label: 'Quick Launch Game', submenu: quickSwitchItems },
      {
        label: snap.status === 'paused' ? 'Resume Presence' : 'Quick-AFK Toggle',
        enabled: snap.activeGameId !== null && snap.status !== 'idle',
        click: () => {
          this.deps.presence.toggleAfk().catch(() => {});
        },
      },
      {
        label: 'Turn Off Presence',
        enabled: snap.activeGameId !== null,
        click: () => {
          this.deps.presence.turnOff().catch(() => {});
        },
      },
      { type: 'separator' },
      { label: 'Open Launcher', click: () => this.deps.onShowWindow() },
      { label: 'Quit', click: () => this.deps.onQuit() },
    ]);

    this.tray.setToolTip(`Game Presence Launcher — ${statusLabel}`);
    this.tray.setContextMenu(menu);
  }
}
