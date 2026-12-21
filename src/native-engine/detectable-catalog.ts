import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  DetectableApplicationSchema,
  ResolvedDetectableEntrySchema,
  type DetectableApplication,
  type ResolvedDetectableEntry,
} from './priority-registry-types';

export const DETECTABLE_API_URL =
  'https://discord.com/api/v9/applications/detectable';
const ALLOWED_DETECTABLE_HOST = 'discord.com';
const DEFAULT_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const FETCH_TIMEOUT_MS = 10_000;
const MAX_REL_PATH_LENGTH = 180;

const WINDOWS_RESERVED_STEMS = new Set([
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
]);

const CacheEnvelopeSchema = z.object({
  etag: z.string().nullable(),
  fetchedAtMs: z.number().int().nonnegative(),
  apps: z.array(DetectableApplicationSchema),
});
type CacheEnvelope = z.infer<typeof CacheEnvelopeSchema>;

export interface DetectableRefreshResult {
  source: 'network' | 'not_modified' | 'cache' | 'snapshot';
  count: number;
  error?: string;
}

export interface DetectableCatalogOptions {
  cacheFilePath: string;
  snapshotApps?: readonly DetectableApplication[];
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
  cacheTtlMs?: number;
}

/**
 * Produces a safe, lowercase alphanumeric filename slug for fallback synthetic paths.
 */
export function slugifyGameName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned.length > 0 && !WINDOWS_RESERVED_STEMS.has(cleaned)
    ? cleaned
    : 'discord-game';
}

/**
 * Strictly validates and normalizes a Windows relative executable path from Discord's
 * detectable catalog. Rejects path traversal, drive letters, UNC paths, control chars,
 * Windows reserved device names, and non-.exe targets.
 */
export function sanitizeRelativeExePath(
  rawPath: string,
): { relPath: string; exeName: string } | null {
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > MAX_REL_PATH_LENGTH) return null;
  if (/[\x00-\x1f<>:"|?*]/.test(trimmed)) return null;
  if (/^[a-z]:/i.test(trimmed) || trimmed.startsWith('\\\\') || trimmed.startsWith('//')) {
    return null;
  }

  const normalized = trimmed.replace(/\\/g, '/').toLowerCase();
  if (normalized.startsWith('/') || normalized.endsWith('/')) return null;

  const segments = normalized.split('/');
  if (segments.length === 0 || segments.length > 10) return null;

  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') return null;
    if (seg.endsWith('.') || seg.endsWith(' ')) return null;
    const stem = seg.split('.')[0] ?? '';
    if (WINDOWS_RESERVED_STEMS.has(stem)) return null;
  }

  const exeName = segments[segments.length - 1] ?? '';
  if (!exeName.endsWith('.exe') || exeName.length <= 4) return null;

  return { relPath: segments.join('/'), exeName };
}

/**
 * Splits an optional Discord detectable `arguments` string into argv tokens
 * suitable for `child_process.spawn(..., { shell: false })`.
 */
export function tokenizeArguments(rawArgs?: string): string[] {
  if (!rawArgs?.trim()) return [];
  const tokens: string[] = [];
  const pattern = /"([^"]+)"|'([^']+)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(rawArgs)) !== null) {
    const token = match[1] ?? match[2] ?? match[3] ?? '';
    if (token.length > 0) tokens.push(token);
  }
  return tokens;
}

/**
 * Resolves the canonical Windows executable relative path for a Discord Application ID.
 * Filters out launchers and non-Windows entries, preferring argument-free `.exe` entries.
 */
export function resolveDetectableExecutable(
  appId: string,
  fallbackName: string,
  catalog: ReadonlyMap<string, DetectableApplication>,
): ResolvedDetectableEntry {
  const app = catalog.get(appId);
  const canonicalName = app?.name.trim() || fallbackName.trim() || 'Unknown Game';

  if (app) {
    const candidates: Array<{
      relPath: string;
      exeName: string;
      args: string[];
    }> = [];

    for (const exe of app.executables) {
      if (exe.os.toLowerCase() !== 'win32' || exe.is_launcher) continue;
      const safe = sanitizeRelativeExePath(exe.name);
      if (!safe) continue;
      candidates.push({
        relPath: safe.relPath,
        exeName: safe.exeName,
        args: tokenizeArguments(exe.arguments),
      });
    }

    const chosen =
      candidates.find((c) => c.args.length === 0) ?? candidates[0] ?? null;

    if (chosen) {
      return ResolvedDetectableEntrySchema.parse({
        appId,
        canonicalName,
        relPath: chosen.relPath,
        exeName: chosen.exeName,
        arguments: chosen.args,
        verified: true,
      });
    }
  }

  const slug = slugifyGameName(canonicalName);
  return ResolvedDetectableEntrySchema.parse({
    appId,
    canonicalName,
    relPath: `${slug}/${slug}.exe`,
    exeName: `${slug}.exe`,
    arguments: [],
    verified: false,
  });
}

function parseRawDetectableArray(payload: unknown): DetectableApplication[] {
  if (!Array.isArray(payload)) return [];
  const valid: DetectableApplication[] = [];
  for (const item of payload) {
    // Parse item-by-item so one malformed upstream Discord entry never drops the catalog.
    const parsed = DetectableApplicationSchema.safeParse(item);
    if (parsed.success) {
      valid.push(parsed.data);
    }
  }
  return valid;
}

export class DetectableCatalogService {
  private readonly cacheFilePath: string;
  private readonly fetchImpl: typeof fetch;
  private readonly nowMs: () => number;
  private readonly cacheTtlMs: number;
  private readonly snapshotMap: Map<string, DetectableApplication>;

  private catalogMap = new Map<string, DetectableApplication>();
  private etag: string | null = null;
  private fetchedAtMs = 0;

  constructor(options: DetectableCatalogOptions) {
    this.cacheFilePath = options.cacheFilePath;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.nowMs = options.nowMs ?? (() => Date.now());
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
    this.snapshotMap = new Map(
      (options.snapshotApps ?? []).map((app) => [app.id, app]),
    );
    this.catalogMap = new Map(this.snapshotMap);
  }

  get size(): number {
    return this.catalogMap.size;
  }

  async initialize(): Promise<DetectableRefreshResult> {
    await this.loadCacheFromDisk();
    return this.refresh(false);
  }

  resolve(appId: string, fallbackName: string): ResolvedDetectableEntry {
    return resolveDetectableExecutable(appId, fallbackName, this.catalogMap);
  }

  private async loadCacheFromDisk(): Promise<boolean> {
    try {
      const raw = await fs.readFile(this.cacheFilePath, 'utf8');
      const parsed = CacheEnvelopeSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) return false;
      this.etag = parsed.data.etag;
      this.fetchedAtMs = parsed.data.fetchedAtMs;
      this.mergeIntoCatalog(parsed.data.apps);
      return true;
    } catch {
      return false;
    }
  }

  private mergeIntoCatalog(apps: readonly DetectableApplication[]): void {
    const merged = new Map<string, DetectableApplication>(this.snapshotMap);
    for (const app of apps) {
      merged.set(app.id, app);
    }
    this.catalogMap = merged;
  }

  private async persistCache(apps: readonly DetectableApplication[]): Promise<void> {
    const dir = path.dirname(this.cacheFilePath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = `${this.cacheFilePath}.tmp`;
    const envelope: CacheEnvelope = {
      etag: this.etag,
      fetchedAtMs: this.fetchedAtMs,
      apps: [...apps],
    };
    await fs.writeFile(tmpPath, JSON.stringify(envelope), 'utf8');
    await fs.rename(tmpPath, this.cacheFilePath);
  }

  async refresh(force = false): Promise<DetectableRefreshResult> {
    const now = this.nowMs();
    if (!force && this.fetchedAtMs > 0 && now - this.fetchedAtMs < this.cacheTtlMs) {
      return { source: 'cache', count: this.catalogMap.size };
    }

    const url = new URL(DETECTABLE_API_URL);
    if (url.protocol !== 'https:' || url.hostname !== ALLOWED_DETECTABLE_HOST) {
      return {
        source: this.fetchedAtMs > 0 ? 'cache' : 'snapshot',
        count: this.catalogMap.size,
        error: 'Blocked disallowed detectable catalog host',
      };
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (this.etag) {
      headers['If-None-Match'] = this.etag;
    }

    try {
      const response = await this.fetchImpl(url.toString(), {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (response.status === 304) {
        this.fetchedAtMs = now;
        await this.persistCache(Array.from(this.catalogMap.values()));
        return { source: 'not_modified', count: this.catalogMap.size };
      }

      if (!response.ok) {
        return {
          source: this.fetchedAtMs > 0 ? 'cache' : 'snapshot',
          count: this.catalogMap.size,
          error: `HTTP ${response.status}`,
        };
      }

      const rawJson: unknown = await response.json();
      const apps = parseRawDetectableArray(rawJson);
      if (apps.length === 0) {
        return {
          source: this.fetchedAtMs > 0 ? 'cache' : 'snapshot',
          count: this.catalogMap.size,
          error: 'Empty detectable payload',
        };
      }

      this.etag = response.headers.get('etag');
      this.fetchedAtMs = now;
      this.mergeIntoCatalog(apps);
      await this.persistCache(apps);
      return { source: 'network', count: this.catalogMap.size };
    } catch (err) {
      return {
        source: this.fetchedAtMs > 0 ? 'cache' : 'snapshot',
        count: this.catalogMap.size,
        error: err instanceof Error ? err.message : 'Unknown network error',
      };
    }
  }
}
