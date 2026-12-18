import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { TelemetryBus } from '../telemetry-bus';
import { resolveSafeGamePath, type EnvPathOverrides } from './path-resolver';

export const MAX_HEADER_BYTES = 256 * 1024;

export interface C3SaveWatcherConfig {
  watchDir: string;
  extensions: string[];
  modeLabel?: string;
  headerKind?: 'json' | 'xml' | 'text' | 'filename';
  headerRegex?: string;
  jsonFields?: Record<string, string>;
  ttlMs?: number;
}

export class C3SaveWatcherEngine {
  private readonly resolvedDir: string | null;
  private watcher: fs.FSWatcher | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private debounceTimer: NodeJS.Timeout | null = null;
  private lastSeenKey: string | null = null;

  constructor(
    private readonly packId: string,
    private readonly config: C3SaveWatcherConfig,
    private readonly bus: TelemetryBus,
    envOverrides?: EnvPathOverrides
  ) {
    this.resolvedDir = resolveSafeGamePath(config.watchDir, envOverrides);
  }

  public start(): void {
    if (!this.resolvedDir) return;
    try {
      if (fs.existsSync(this.resolvedDir)) {
        this.watcher = fs.watch(this.resolvedDir, () => {
          if (this.debounceTimer) clearTimeout(this.debounceTimer);
          this.debounceTimer = setTimeout(() => {
            void this.scanOnce();
          }, 750);
          this.debounceTimer.unref();
        });
      }
    } catch {
      // Fall back cleanly to stat-mtime polling
    }

    if (!this.pollTimer) {
      this.pollTimer = setInterval(() => {
        void this.scanOnce();
      }, 3000);
      this.pollTimer.unref();
    }
  }

  public stop(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.watcher?.close();
    this.watcher = null;
  }

  public async scanOnce(nowMs = Date.now()): Promise<Record<string, unknown> | null> {
    if (!this.resolvedDir) return null;
    try {
      const entries = await fsp.readdir(this.resolvedDir, { withFileTypes: true });
      const exts = new Set(this.config.extensions.map((e) => e.toLowerCase()));
      let newest: { filePath: string; name: string; mtimeMs: number; size: number } | null = null;

      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const ext = path.extname(entry.name).toLowerCase();
        if (exts.size > 0 && !exts.has(ext)) continue;
        const full = path.join(this.resolvedDir, entry.name);
        const st = await fsp.stat(full);
        if (!newest || st.mtimeMs > newest.mtimeMs) {
          newest = { filePath: full, name: entry.name, mtimeMs: st.mtimeMs, size: st.size };
        }
      }

      if (!newest) return null;
      const seenKey = `${newest.filePath}:${newest.mtimeMs}:${newest.size}`;
      if (seenKey === this.lastSeenKey) return null;
      this.lastSeenKey = seenKey;

      const fields = await this.extractHeaderFields(newest.filePath, newest.name, newest.mtimeMs);
      this.bus.publish({
        packId: this.packId,
        channel: 'C3',
        tsMs: nowMs,
        ttlMs: this.config.ttlMs ?? 60_000,
        source: 'c3-save-watcher',
        fields,
      });
      return fields;
    } catch {
      return null;
    }
  }

  private async extractHeaderFields(
    filePath: string,
    fileName: string,
    mtimeMs: number
  ): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = {
      mode: this.config.modeLabel ?? 'In Game',
      saveFile: fileName,
      saveUpdatedAtMs: Math.round(mtimeMs),
    };

    if (this.config.headerKind === 'filename') {
      if (this.config.headerRegex) {
        const m = new RegExp(this.config.headerRegex).exec(fileName);
        if (m?.groups) Object.assign(out, m.groups);
      }
      return out;
    }

    let handle: fsp.FileHandle | null = null;
    try {
      handle = await fsp.open(filePath, 'r');
      const st = await handle.stat();
      const len = Math.min(st.size, MAX_HEADER_BYTES);
      const buf = Buffer.allocUnsafe(len);
      const { bytesRead } = await handle.read(buf, 0, len, 0);
      const text = buf.subarray(0, bytesRead).toString('utf8');

      if (this.config.headerKind === 'json' && st.size <= MAX_HEADER_BYTES) {
        const parsed = JSON.parse(text) as Record<string, unknown>;
        if (this.config.jsonFields) {
          for (const [src, dest] of Object.entries(this.config.jsonFields)) {
            if (parsed[src] !== undefined) out[dest] = parsed[src];
          }
        }
      } else if (this.config.headerRegex) {
        const m = new RegExp(this.config.headerRegex).exec(text);
        if (m?.groups) {
          for (const [k, v] of Object.entries(m.groups)) {
            if (typeof v === 'string' && v.trim()) out[k] = v.trim().slice(0, 128);
          }
        }
      }
    } catch {
      // Keep metadata-only result if binary or partial save write
    } finally {
      await handle?.close().catch(() => {});
    }

    return out;
  }
}
