import { globalShortcut } from 'electron';
import type { StructuredLogger } from '../../src/core/logger';
import type { PresenceManager } from '../../src/core/presence-manager';
import type { LibraryStore } from '../../src/games/library-store';
import { validateAccelerator } from '../../src/shared/hotkey-validator';
import type { AppSettings } from '../../src/shared/types';

export type HotkeyErrorMap = Partial<Record<'globalToggleHotkey' | 'globalAfkHotkey', string>>;

export class HotkeyManager {
  constructor(
    private readonly store: LibraryStore,
    private readonly presence: PresenceManager,
    private readonly logger: StructuredLogger
  ) {}

  public applyFromSettings(): HotkeyErrorMap {
    const settings = this.store.getSettings();
    return this.registerShortcuts(settings.globalToggleHotkey, settings.globalAfkHotkey);
  }

  public updateHotkeys(patch: {
    globalToggleHotkey?: string;
    globalAfkHotkey?: string;
  }): { settings: AppSettings; errors: HotkeyErrorMap } {
    const current = this.store.getSettings();
    const nextToggle =
      patch.globalToggleHotkey !== undefined
        ? patch.globalToggleHotkey.trim()
        : current.globalToggleHotkey;
    const nextAfk =
      patch.globalAfkHotkey !== undefined
        ? patch.globalAfkHotkey.trim()
        : current.globalAfkHotkey;

    const errors: HotkeyErrorMap = {};
    const vToggle = validateAccelerator(nextToggle);
    const vAfk = validateAccelerator(nextAfk);

    if (!vToggle.valid) errors.globalToggleHotkey = vToggle.reason;
    if (!vAfk.valid) errors.globalAfkHotkey = vAfk.reason;

    if (
      vToggle.valid &&
      vAfk.valid &&
      vToggle.normalized &&
      vToggle.normalized.toLowerCase() === vAfk.normalized.toLowerCase()
    ) {
      errors.globalAfkHotkey = 'Toggle and Quick-AFK shortcuts must be different.';
    }

    const savedToggle = vToggle.valid ? vToggle.normalized : current.globalToggleHotkey;
    const savedAfk = vAfk.valid && !errors.globalAfkHotkey ? vAfk.normalized : current.globalAfkHotkey;

    const regErrors = this.registerShortcuts(savedToggle, savedAfk);
    const mergedErrors: HotkeyErrorMap = { ...errors, ...regErrors };

    const updated = this.store.updateSettings({
      globalToggleHotkey: regErrors.globalToggleHotkey ? '' : savedToggle,
      globalAfkHotkey: regErrors.globalAfkHotkey ? '' : savedAfk,
    });

    return { settings: updated, errors: mergedErrors };
  }

  public unregisterAll(): void {
    try {
      globalShortcut.unregisterAll();
    } catch {
      // Ignore cleanup errors on exit
    }
  }

  private registerShortcuts(toggleAccel: string, afkAccel: string): HotkeyErrorMap {
    this.unregisterAll();
    const errors: HotkeyErrorMap = {};

    if (toggleAccel) {
      try {
        const ok = globalShortcut.register(toggleAccel, () => {
          void this.handleToggleHotkey();
        });
        if (!ok) {
          errors.globalToggleHotkey = 'Shortcut is already in use by another application.';
          this.logger.warn('hotkeys', 'Failed to register toggle hotkey', { toggleAccel });
        }
      } catch {
        errors.globalToggleHotkey = 'Invalid Electron shortcut format.';
      }
    }

    if (afkAccel) {
      try {
        const ok = globalShortcut.register(afkAccel, () => {
          this.presence.toggleAfk().catch(() => {});
        });
        if (!ok) {
          errors.globalAfkHotkey = 'Shortcut is already in use by another application.';
          this.logger.warn('hotkeys', 'Failed to register AFK hotkey', { afkAccel });
        }
      } catch {
        errors.globalAfkHotkey = 'Invalid Electron shortcut format.';
      }
    }

    return errors;
  }

  private async handleToggleHotkey(): Promise<void> {
    const snap = this.presence.getSnapshot();
    if (snap.activeGameId && snap.status !== 'idle') {
      await this.presence.turnOff().catch(() => {});
      return;
    }

    const lastId = this.store.getSettings().lastActiveGameId;
    const fallback = this.store.getGames(false).find((g) => g.clientId);
    const targetId = lastId && this.store.getById(lastId)?.clientId ? lastId : fallback?.id;
    if (targetId) {
      await this.presence.turnOn({ gameId: targetId }).catch(() => {});
    }
  }
}
