import fs from 'node:fs';
import { Menu, nativeImage, Tray } from 'electron';
import type { PresenceManager } from '../../src/core/presence-manager';
import type { LibraryStore } from '../../src/games/library-store';
import { getAssetPath } from './window';

export interface TrayDependencies {
  store: LibraryStore;
  presence: PresenceManager;
  onShowWindow: () => void;
  onQuit: () => void;
}

export class TrayController {
  private tray: Tray | null = null;

  constructor(private readonly deps: TrayDependencies) {}

  public setup(): void {
    const trayPath = getAssetPath('tray-icon.png');
    const image = fs.existsSync(trayPath)
      ? nativeImage.createFromPath(trayPath)
      : nativeImage.createEmpty();

    this.tray = new Tray(image);
    this.tray.on('double-click', () => this.deps.onShowWindow());
    this.rebuildMenu();
  }

  public rebuildMenu(): void {
    if (!this.tray) return;

    const snap = this.deps.presence.getSnapshot();
    const visibleGames = this.deps.store
      .getGames(false)
      .filter((g) => g.clientId)
      .slice(0, 10);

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
              this.deps.presence.turnOn({ gameId: g.id }).catch(() => {});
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
