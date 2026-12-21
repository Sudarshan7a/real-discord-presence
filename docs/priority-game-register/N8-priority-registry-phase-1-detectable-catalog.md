# N8 — Phase 1: Detectable Manifest Resolver & Path-Safety Guard

**Track:** Track B (Settings → Registered Games Persistence) + shared foundation for Engine A & Engine B  
**Depends On:** Phase 0 (`src/native-engine/priority-registry-types.ts`)  
**Runtime Impact:** Additive only. Introduces the catalog resolver, disk cache, offline snapshot generator, and unit tests without altering active Engine A/B flows yet.

---

## 1. Why This Phase Matters

Discord's native scanner (`discord_utils`) and `RunningGameStore` match processes against Discord's public detectable applications catalog (`https://discord.com/api/v9/applications/detectable`). Three catalog quirks break naive implementations:

1. **Relative directory suffix matching:** Entries like `"win64/cs2.exe"` or `"shooter/binaries/win64/valorant-win64-shipping.exe"` require matching parent folder segments, not just the `.exe` basename.
2. **Launcher filtering:** Executables with `is_launcher: true` are ignored for verified Registered Games entries.
3. **Unlisted / `executables: []` titles:** Newer or RPC-only games have no `win32` executable signature in Discord's catalog and must cleanly fall back to a deterministic synthetic path (`verified: false`) so Phase 4's `RUNNING_GAME_ADD_OVERRIDE` fallback can persist them.

---

## 2. Files to Create

| Action | Path | Purpose |
|---|---|---|
| **Create** | `src/native-engine/detectable-catalog.ts` | Path-safety sanitizer, `resolveDetectableExecutable`, and ETag-cached `DetectableCatalogService` (~255 LOC) |
| **Create** | `scripts/sync-detectable-snapshot.ts` | Dev-only script to refresh the bundled 92-app offline snapshot from Discord's public API (~75 LOC) |
| **Create** | `src/native-engine/detectable-snapshot.json` | Offline bundled subset for the repo's 92 verified App IDs (generated via `sync-detectable-snapshot.ts`) |
| **Create** | `src/native-engine/__tests__/detectable-catalog.test.ts` | Pure unit tests with injected `fetch` + temp cache directory (zero live network calls) |

---

## 3. Implementation: `src/native-engine/detectable-catalog.ts`

Create `src/native-engine/detectable-catalog.ts`:

```ts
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
```

---

## 4. Offline Snapshot Generator: `scripts/sync-detectable-snapshot.ts`

Create `scripts/sync-detectable-snapshot.ts` so your 92 verified Application IDs always have an offline fallback without bloating the repo with Discord's full 10,000+ app list:

```ts
import fs from 'node:fs/promises';
import path from 'node:path';
import { DETECTABLE_API_URL } from '../src/native-engine/detectable-catalog';
import {
  DetectableApplicationSchema,
  type DetectableApplication,
} from '../src/native-engine/priority-registry-types';

const METADATA_PATH = path.resolve(
  process.cwd(),
  'src/shared/discord-game-metadata.json',
);
const OUTPUT_PATH = path.resolve(
  process.cwd(),
  'src/native-engine/detectable-snapshot.json',
);

async function main(): Promise<void> {
  const metadataRaw = await fs.readFile(METADATA_PATH, 'utf8');
  const appIdMatches = new Set(metadataRaw.match(/\b\d{17,20}\b/g) ?? []);
  if (appIdMatches.size === 0) {
    throw new Error(`No Discord Application IDs found in ${METADATA_PATH}`);
  }

  const res = await fetch(DETECTABLE_API_URL, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch detectable catalog: HTTP ${res.status}`);
  }

  const payload: unknown = await res.json();
  if (!Array.isArray(payload)) {
    throw new Error('Unexpected detectable payload shape');
  }

  const subset: DetectableApplication[] = [];
  for (const item of payload) {
    const parsed = DetectableApplicationSchema.safeParse(item);
    if (!parsed.success) continue;
    if (!appIdMatches.has(parsed.data.id)) continue;

    // Keep only win32 executables to keep the bundled snapshot minimal
    subset.push({
      id: parsed.data.id,
      name: parsed.data.name,
      executables: parsed.data.executables.filter(
        (e) => e.os.toLowerCase() === 'win32',
      ),
    });
  }

  subset.sort((a, b) => a.id.localeCompare(b.id));
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(subset, null, 2)}\n`, 'utf8');
  console.log(
    `Wrote ${subset.length} detectable entries (matched from ${appIdMatches.size} IDs) to ${OUTPUT_PATH}`,
  );
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
```

Adjust `METADATA_PATH` to the exact path of `discord-game-metadata.json` in your repo, then run:

```bash
pnpm dlx tsx scripts/sync-detectable-snapshot.ts
```

> **Note:** If you are running offline during Phase 1, initialize `src/native-engine/detectable-snapshot.json` as `[]` and populate it later with the command above.

---

## 5. Unit Tests: `src/native-engine/__tests__/detectable-catalog.test.ts`

Create `src/native-engine/__tests__/detectable-catalog.test.ts`:

```ts
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DetectableCatalogService,
  resolveDetectableExecutable,
  sanitizeRelativeExePath,
  tokenizeArguments,
} from '../detectable-catalog';
import type { DetectableApplication } from '../priority-registry-types';

const tempDirs: string[] = [];

async function makeTempCachePath(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gpe-detectable-'));
  tempDirs.push(dir);
  return path.join(dir, 'discord-detectable.json');
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })),
  );
});

describe('sanitizeRelativeExePath', () => {
  it('normalizes valid nested Windows relative paths', () => {
    expect(sanitizeRelativeExePath('Win64\\CS2.EXE')).toEqual({
      relPath: 'win64/cs2.exe',
      exeName: 'cs2.exe',
    });
  });

  it('rejects path traversal, absolute drives, UNC paths, reserved names, and non-exe targets', () => {
    const badPaths = [
      '../cmd.exe',
      'win64/../../evil.exe',
      'C:\\Windows\\System32\\cmd.exe',
      '/etc/passwd.exe',
      '\\\\server\\share\\game.exe',
      'win64/con.exe',
      'win64/aux.exe',
      'win64/game.dll',
      'win64/game.exe\0.txt',
      'win64/game?.exe',
    ];
    for (const p of badPaths) {
      expect(sanitizeRelativeExePath(p), `expected reject for ${p}`).toBeNull();
    }
  });
});

describe('tokenizeArguments', () => {
  it('handles quoted and unquoted flags cleanly', () => {
    expect(tokenizeArguments('-launch_product=valorant -region "ap"')).toEqual([
      '-launch_product=valorant',
      '-region',
      'ap',
    ]);
    expect(tokenizeArguments("-game 'cs go' --steam")).toEqual([
      '-game',
      'cs go',
      '--steam',
    ]);
  });
});

describe('resolveDetectableExecutable', () => {
  const catalog = new Map<string, DetectableApplication>([
    [
      '111111111111111111',
      {
        id: '111111111111111111',
        name: 'Counter-Strike 2',
        executables: [
          { os: 'darwin', name: 'cs2.app', is_launcher: false },
          { os: 'win32', name: 'launcher/cs2_launcher.exe', is_launcher: true },
          { os: 'win32', name: 'win64/cs2_arg.exe', is_launcher: false, arguments: '-steam' },
          { os: 'win32', name: 'game\\bin\\win64\\cs2.exe', is_launcher: false },
        ],
      },
    ],
    [
      '222222222222222222',
      {
        id: '222222222222222222',
        name: 'Arg Only Title',
        executables: [
          { os: 'win32', name: 'bin/client.exe', is_launcher: false, arguments: '-mode "online"' },
        ],
      },
    ],
    [
      '333333333333333333',
      {
        id: '333333333333333333',
        name: 'Marathon',
        executables: [],
      },
    ],
  ]);

  it('filters darwin/launchers and prefers argument-free win32 executables', () => {
    const resolved = resolveDetectableExecutable('111111111111111111', 'CS2', catalog);
    expect(resolved).toEqual({
      appId: '111111111111111111',
      canonicalName: 'Counter-Strike 2',
      relPath: 'game/bin/win64/cs2.exe',
      exeName: 'cs2.exe',
      arguments: [],
      verified: true,
    });
  });

  it('falls back to argument-requiring win32 executable when no arg-free option exists', () => {
    const resolved = resolveDetectableExecutable('222222222222222222', 'Arg Only', catalog);
    expect(resolved.verified).toBe(true);
    expect(resolved.relPath).toBe('bin/client.exe');
    expect(resolved.arguments).toEqual(['-mode', 'online']);
  });

  it('returns deterministic unverified fallback for executables: [] titles', () => {
    const resolved = resolveDetectableExecutable('333333333333333333', 'Marathon', catalog);
    expect(resolved).toEqual({
      appId: '333333333333333333',
      canonicalName: 'Marathon',
      relPath: 'marathon/marathon.exe',
      exeName: 'marathon.exe',
      arguments: [],
      verified: false,
    });
  });
});

describe('DetectableCatalogService', () => {
  it('fetches, persists ETag cache, handles 304, and degrades to snapshot offline', async () => {
    const cacheFilePath = await makeTempCachePath();
    let clock = 1_766_200_000_000;

    const snapshotApps: DetectableApplication[] = [
      {
        id: '356875221078245376',
        name: 'VALORANT',
        executables: [
          {
            os: 'win32',
            name: 'shooter/binaries/win64/valorant-win64-shipping.exe',
            is_launcher: false,
          },
        ],
      },
    ];

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            { id: 'bad-id', name: 'Corrupt Entry' }, // Should be skipped cleanly
            {
              id: '444444444444444444',
              name: 'Genshin Impact',
              executables: [{ os: 'win32', name: 'GenshinImpact.exe', is_launcher: false }],
            },
          ]),
          { status: 200, headers: { etag: '"v1-etag"' } },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
      .mockRejectedValueOnce(new Error('ECONNREFUSED'));

    const service = new DetectableCatalogService({
      cacheFilePath,
      snapshotApps,
      fetchImpl: fetchMock,
      nowMs: () => clock,
      cacheTtlMs: 60_000,
    });

    // 1. Initial network fetch merges snapshot + network and skips corrupt entries
    const first = await service.initialize();
    expect(first.source).toBe('network');
    expect(service.resolve('444444444444444444', 'Genshin').relPath).toBe('genshinimpact.exe');
    expect(service.resolve('356875221078245376', 'VALORANT').verified).toBe(true);

    // 2. Within TTL returns cached without calling fetch again
    const cached = await service.refresh(false);
    expect(cached.source).toBe('cache');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 3. Past TTL sends If-None-Match and handles 304 Not Modified
    clock += 120_000;
    const notMod = await service.refresh(false);
    expect(notMod.source).toBe('not_modified');
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({ 'If-None-Match': '"v1-etag"' }),
      }),
    );

    // 4. Network failure falls back gracefully without throwing
    clock += 120_000;
    const offline = await service.refresh(false);
    expect(offline.source).toBe('cache');
    expect(offline.error).toContain('ECONNREFUSED');
  });
});
```

---

## 6. Acceptance Criteria & Mandatory Verification Gate

Phase 1 is complete only when:
- [ ] `src/native-engine/detectable-catalog.ts` is `< 300 LOC`, strictly typed, and validates every relative executable path against traversal and Windows reserved names.
- [ ] Corrupted upstream Discord entries are skipped individually without breaking catalog parsing.
- [ ] All unit tests in `detectable-catalog.test.ts` pass offline with zero real network calls.
- [ ] The full verification gate passes green:

```bash
pnpm typecheck
pnpm test
pnpm run release:verify:v4
pnpm run validate:packs
pnpm build
```
