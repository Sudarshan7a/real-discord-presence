import fs from 'node:fs';
import type { PackRegistry } from './pack-registry';

export interface UserPackWatcherOptions {
  debounceMs?: number;
  onReload?: () => void;
  onError?: (err: unknown) => void;
}

/**
 * Debounced `fs.watch` hot-reloader for `%APPDATA%/<app>/packs/` user drop-in packs.
 */
export class UserPackWatcher {
  private watcher: fs.FSWatcher | null = null;
  private timer: NodeJS.Timeout | null = null;
  private readonly debounceMs: number;
  private readonly onReload?: () => void;
  private readonly onError?: (err: unknown) => void;

  constructor(
    private readonly userPacksDir: string,
    private readonly registry: PackRegistry,
    options: UserPackWatcherOptions = {}
  ) {
    this.debounceMs = Math.max(50, options.debounceMs ?? 250);
    this.onReload = options.onReload;
    this.onError = options.onError;
  }

  public start(): void {
    this.stop();
    try {
      fs.mkdirSync(this.userPacksDir, { recursive: true });
      this.watcher = fs.watch(this.userPacksDir, { persistent: false }, (_event, filename) => {
        if (filename && !filename.toLowerCase().endsWith('.json')) return;
        this.scheduleReload();
      });
      this.watcher.on('error', (err) => this.onError?.(err));
    } catch (err) {
      this.onError?.(err);
    }
  }

  public stop(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
  }

  private scheduleReload(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      try {
        this.registry.reloadFromDisk();
        this.onReload?.();
      } catch (err) {
        this.onError?.(err);
      }
    }, this.debounceMs);
    this.timer.unref();
  }
}
