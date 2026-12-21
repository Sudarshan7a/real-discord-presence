# N12 — Phase 5: DualEngineRouter Unification, PID Alignment & Live Asset Protection

**Track:** Shared Integration (Track A Priority + Track B Registered Games + Section 4 Live Asset Invariant)  
**Depends On:** Phase 0 (`priority-registry-types.ts`), Phase 2 (`stub-path-planner.ts` / Engine A), Phase 3 (`console-bridge-priority.ts`), Phase 4 (`canonical-running-game.ts`, `console-bridge-registry.ts`)  
**Runtime Impact:** Eliminates duplicate activity cards, binds `HardenedDiscordIpc` to the active Engine B synthetic PID or Engine A stub PID, hash-gates redundant dispatches, and guarantees live Discord activity images are never broken by raw URLs or empty Engine B overwrites.

---

## 1. Failure Modes Solved in This Phase

1. **Duplicate / Competing Cards:** Sending Electron's `process.pid` over `HardenedDiscordIpc` while Engine A or Engine B registers a different `pid` makes Discord display two separate cards that fight for priority. Unifying `pid` + `application_id` lets Discord merge Rich Presence directly onto the detected game entry.
2. **Broken Live Activity Images:** Discord's live presence breaks when `cdn.discordapp.com/app-icons/...` URLs, SVGs, unuploaded custom keys, or raw `https://` URLs in Engine B `LOCAL_ACTIVITY_UPDATE` are sent—or when `DualEngineRouter` overwrites a valid `SET_ACTIVITY` payload with an empty/raw Engine B payload.
3. **IPC & Bridge Dispatch Spam:** Repeating identical `SET_ACTIVITY` or `LOCAL_ACTIVITY_UPDATE` payloads (for example, on telemetry ticks or 30s `lastFocused` bumps) wastes CPU and risks Discord IPC rate-limiting. Hash-gating suppresses unchanged wire frames while allowing intentional forced refreshes on PID/engine transitions.

---

## 2. Files to Create / Update

| Action | Path | Purpose |
|---|---|---|
| **Create** | `src/native-engine/activity-asset-sanitizer.ts` | Wire-safe Discord asset sanitizer, tooltip clamp, memoized Engine B `mp:external/...` resolver, and payload hash generator (~175 LOC) |
| **Create** | `src/native-engine/session-dispatch-coordinator.ts` | Single-PID / single-AppID coordinator between `DualEngineRouter`, `HardenedDiscordIpc`, Engine A, and Engine B with hash-gating (~210 LOC) |
| **Update** | `src/native-engine/dual-engine-router.ts` (or existing router) | Delegate PID selection and asset-safe dispatch to `SessionDispatchCoordinator`; prevent Engine B from overwriting valid IPC `assets` |
| **Update** | `HardenedDiscordIpc` (`SET_ACTIVITY` handler) | Accept dynamic `pid` per dispatch and log structured `SET_ACTIVITY` response frames (`evt: "ERROR"` / `data.assets`) |
| **Create** | `src/native-engine/__tests__/session-dispatch-coordinator.test.ts` | Unit tests for PID precedence, live-image sanitization, `mp:external` memoization, no-clobber routing, and hash-gating |

---

## 3. Implementation: `src/native-engine/activity-asset-sanitizer.ts`

Create `src/native-engine/activity-asset-sanitizer.ts`:

```ts
import crypto from 'node:crypto';

export interface DiscordWireAssets {
  large_image?: string;
  large_text?: string;
  small_image?: string;
  small_text?: string;
}

export interface DiscordWireActivity {
  application_id: string;
  name?: string;
  type?: 0 | 2 | 3 | 5;
  status_display_type?: 0 | 1 | 2;
  details?: string;
  details_url?: string;
  state?: string;
  state_url?: string;
  timestamps?: {
    start?: number;
    end?: number;
  };
  assets?: DiscordWireAssets;
  buttons?: Array<{ label: string; url: string }>;
  instance?: boolean;
}

export type ExternalAssetIdFetcher = (
  appId: string,
  urls: readonly string[],
) => Promise<Array<string | null | undefined>>;

const MAX_ASSET_KEY_LEN = 300;
const MIN_TOOLTIP_LEN = 2;
const MAX_TOOLTIP_LEN = 128;
const DISCORD_CDN_HOSTS = new Set([
  'cdn.discordapp.com',
  'media.discordapp.net',
  'images-ext-1.discordapp.net',
  'images-ext-2.discordapp.net',
]);
const ALLOWED_EXTERNAL_IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif)(\?.*)?$/i;

/**
 * Returns true if the candidate string is a valid non-Discord HTTPS raster/animated
 * image URL eligible for live Discord presence (no SVGs, no Discord app-icons URLs).
 */
export function isValidExternalImageUrl(raw: string): boolean {
  if (!raw || raw.length > MAX_ASSET_KEY_LEN) return false;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase();
  if (DISCORD_CDN_HOSTS.has(host)) return false;
  const pathLower = parsed.pathname.toLowerCase();
  if (pathLower.endsWith('.svg')) return false;
  // Allow explicit raster/animated extensions or extensionless CDN image routes,
  // while blocking known non-image static files.
  if (/\.(html?|js|css|json|xml|txt|ico)$/i.test(pathLower)) return false;
  if (pathLower.includes('.') && !ALLOWED_EXTERNAL_IMAGE_EXT.test(pathLower)) {
    return false;
  }
  return true;
}

function sanitizeTooltip(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (trimmed.length < MIN_TOOLTIP_LEN) return undefined;
  return trimmed.slice(0, MAX_TOOLTIP_LEN);
}

/**
 * Sanitizes a single image field for Discord IPC `SET_ACTIVITY`.
 * - Omits default official game icons (caller passes undefined) so Discord renders
 *   the official `application_id` catalog icon live.
 * - Rejects `cdn.discordapp.com/app-icons/...` URLs, SVGs, empty strings, and
 *   unuploaded custom keys when `allowUploadedAssetKeys` is false.
 */
export function sanitizeIpcImageField(
  raw: string | undefined,
  options: { allowUploadedAssetKeys?: boolean } = {},
): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_ASSET_KEY_LEN) return undefined;

  if (trimmed.startsWith('mp:external/')) {
    return trimmed;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return isValidExternalImageUrl(trimmed) ? trimmed : undefined;
  }

  // Raw non-URL asset keys only work when uploaded to the user's own Discord App ID.
  // Never pass unuploaded string keys under an official game's application_id.
  if (!options.allowUploadedAssetKeys) return undefined;
  if (!/^[a-z0-9_-]{1,300}$/i.test(trimmed)) return undefined;
  return trimmed;
}

/**
 * Sanitizes activity `assets` for wire dispatch. Omits the entire `assets` object
 * if no valid fields remain so Discord cleanly falls back to the official app icon.
 */
export function sanitizeWireAssets(
  rawAssets: DiscordWireAssets | undefined,
  options: { allowUploadedAssetKeys?: boolean } = {},
): DiscordWireAssets | undefined {
  if (!rawAssets) return undefined;

  const largeImage = sanitizeIpcImageField(rawAssets.large_image, options);
  const smallImage = sanitizeIpcImageField(rawAssets.small_image, options);
  const largeText = largeImage ? sanitizeTooltip(rawAssets.large_text) : undefined;
  const smallText = smallImage ? sanitizeTooltip(rawAssets.small_text) : undefined;

  const out: DiscordWireAssets = {};
  if (largeImage) out.large_image = largeImage;
  if (largeText) out.large_text = largeText;
  if (smallImage) out.small_image = smallImage;
  if (smallText) out.small_text = smallText;

  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Memoized Engine B asset resolver. Converts external HTTPS image URLs into
 * Discord `mp:external/...` tokens via `ApplicationAssetUtils.fetchAssetIds`
 * before `LOCAL_ACTIVITY_UPDATE` (or omits the field on failure).
 */
export class EngineBAssetTokenResolver {
  private readonly cache = new Map<string, string | null>();
  private readonly maxEntries: number;

  constructor(
    private readonly fetchAssetIds: ExternalAssetIdFetcher,
    maxEntries = 128,
  ) {
    this.maxEntries = maxEntries;
  }

  clear(): void {
    this.cache.clear();
  }

  async resolveForLocalActivityUpdate(
    appId: string,
    rawAssets: DiscordWireAssets | undefined,
    options: { allowUploadedAssetKeys?: boolean } = {},
  ): Promise<DiscordWireAssets | undefined> {
    const sanitized = sanitizeWireAssets(rawAssets, options);
    if (!sanitized) return undefined;

    const largeImage = await this.resolveSingle(appId, sanitized.large_image);
    const smallImage = await this.resolveSingle(appId, sanitized.small_image);

    const out: DiscordWireAssets = {};
    if (largeImage) {
      out.large_image = largeImage;
      if (sanitized.large_text) out.large_text = sanitized.large_text;
    }
    if (smallImage) {
      out.small_image = smallImage;
      if (sanitized.small_text) out.small_text = sanitized.small_text;
    }

    return Object.keys(out).length > 0 ? out : undefined;
  }

  private async resolveSingle(
    appId: string,
    value: string | undefined,
  ): Promise<string | undefined> {
    if (!value) return undefined;
    if (!value.startsWith('https://')) {
      return value; // Already mp:external/... or verified uploaded key
    }

    const cacheKey = `${appId}|${value}`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey) ?? undefined;
    }

    try {
      const ids = await this.fetchAssetIds(appId, [value]);
      const resolved = ids?.[0]?.trim() || null;
      const validToken =
        resolved && resolved.length <= MAX_ASSET_KEY_LEN && !resolved.startsWith('http')
          ? resolved
          : null;
      this.remember(cacheKey, validToken);
      return validToken ?? undefined;
    } catch {
      // Omit broken external URL rather than poisoning LOCAL_ACTIVITY_UPDATE
      this.remember(cacheKey, null);
      return undefined;
    }
  }

  private remember(key: string, value: string | null): void {
    if (this.cache.size >= this.maxEntries) {
      this.cache.clear();
    }
    this.cache.set(key, value);
  }
}

/**
 * Produces a deterministic SHA-256 hash over wire activity fields + PID
 * for hash-gated Discord IPC and Engine B dispatch.
 */
export function computeWireActivityHash(
  pid: number,
  activity: DiscordWireActivity,
): string {
  const canonical = JSON.stringify({
    pid,
    application_id: activity.application_id,
    name: activity.name ?? null,
    type: activity.type ?? 0,
    status_display_type: activity.status_display_type ?? null,
    details: activity.details ?? null,
    details_url: activity.details_url ?? null,
    state: activity.state ?? null,
    state_url: activity.state_url ?? null,
    timestamps: activity.timestamps ?? null,
    assets: activity.assets ?? null,
    buttons: activity.buttons ?? null,
    instance: activity.instance ?? false,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}
```

---

## 4. Implementation: `src/native-engine/session-dispatch-coordinator.ts`

Create `src/native-engine/session-dispatch-coordinator.ts`:

```ts
import {
  computeWireActivityHash,
  sanitizeWireAssets,
  type DiscordWireActivity,
} from './activity-asset-sanitizer';
import type { ActivePidSource } from './priority-registry-types';

export interface ActivePidContext {
  pid: number;
  source: ActivePidSource;
}

export interface IpcDispatchTransport {
  isConnected(): boolean;
  setActivity(pid: number, activity: DiscordWireActivity): Promise<IpcSetActivityAck>;
  clearActivity(pid: number): Promise<void>;
}

export interface IpcSetActivityAck {
  ok: boolean;
  evt?: string;
  errorCode?: number;
  errorMessage?: string;
  returnedAssets?: Record<string, unknown> | null;
}

export interface EngineBDispatchTransport {
  isConnected(): boolean;
  getSyntheticPid(appId: string): number | null;
  dispatchLocalActivityUpdate(
    pid: number,
    activity: DiscordWireActivity,
  ): Promise<void>;
  clearLocalActivity(pid: number): Promise<void>;
}

export interface EngineAPidProvider {
  getActiveStubPid(appId: string): number | null;
}

export interface CoordinatorDispatchResult {
  dispatched: boolean;
  skippedReason?: 'unchanged_hash' | 'no_transport';
  transportUsed: 'ipc' | 'engine-b' | 'none';
  pidSource: ActivePidSource;
  pid: number;
  ipcAck?: IpcSetActivityAck;
}

export interface SessionDispatchCoordinatorOptions {
  ipc: IpcDispatchTransport;
  engineB: EngineBDispatchTransport;
  engineA: EngineAPidProvider;
  electronPid?: number;
  onDiagnostics?: (entry: {
    level: 'info' | 'warn';
    message: string;
    meta?: Record<string, unknown>;
  }) => void;
}

/**
 * Unifies PID selection, live-asset sanitization, and hash-gated dispatching
 * across HardenedDiscordIpc, Engine B, and Engine A.
 *
 * Critical invariant: When HardenedDiscordIpc is connected, IPC owns Rich Presence
 * (`SET_ACTIVITY`) bound to the unified PID while Engine B owns `RunningGameStore`
 * + priority hooks—preventing Engine B from overwriting valid IPC `assets` with
 * raw or empty `LOCAL_ACTIVITY_UPDATE` payloads.
 */
export class SessionDispatchCoordinator {
  private readonly electronPid: number;
  private lastHash: string | null = null;
  private lastTransport: 'ipc' | 'engine-b' | null = null;
  private lastPidContext: ActivePidContext | null = null;

  constructor(private readonly options: SessionDispatchCoordinatorOptions) {
    this.electronPid = options.electronPid ?? process.pid;
  }

  getActivePidContext(): ActivePidContext | null {
    return this.lastPidContext;
  }

  /**
   * Resolves the single authoritative PID for a game session:
   * Engine B synthetic PID > Engine A stub PID > Electron process PID.
   */
  resolveActivePid(appId: string): ActivePidContext {
    if (this.options.engineB.isConnected()) {
      const syntheticPid = this.options.engineB.getSyntheticPid(appId);
      if (syntheticPid !== null) {
        return { pid: syntheticPid, source: 'engine-b' };
      }
    }

    const stubPid = this.options.engineA.getActiveStubPid(appId);
    if (stubPid !== null) {
      return { pid: stubPid, source: 'engine-a' };
    }

    return { pid: this.electronPid, source: 'electron' };
  }

  /**
   * Sanitizes and dispatches an activity payload using hash-gating so unchanged
   * ticks (or 30s lastFocused keepalives) never emit redundant wire traffic.
   */
  async dispatchActivity(
    rawActivity: DiscordWireActivity,
    options: { allowUploadedAssetKeys?: boolean; force?: boolean } = {},
  ): Promise<CoordinatorDispatchResult> {
    const pidCtx = this.resolveActivePid(rawActivity.application_id);
    const sanitizedAssets = sanitizeWireAssets(rawActivity.assets, {
      allowUploadedAssetKeys: options.allowUploadedAssetKeys,
    });

    const wireActivity: DiscordWireActivity = {
      ...rawActivity,
    };
    if (sanitizedAssets) {
      wireActivity.assets = sanitizedAssets;
    } else {
      delete wireActivity.assets;
    }

    const transport: 'ipc' | 'engine-b' | 'none' = this.options.ipc.isConnected()
      ? 'ipc'
      : this.options.engineB.isConnected()
        ? 'engine-b'
        : 'none';

    if (transport === 'none') {
      return {
        dispatched: false,
        skippedReason: 'no_transport',
        transportUsed: 'none',
        pidSource: pidCtx.source,
        pid: pidCtx.pid,
      };
    }

    const nextHash = computeWireActivityHash(pidCtx.pid, wireActivity);
    if (
      !options.force &&
      nextHash === this.lastHash &&
      transport === this.lastTransport
    ) {
      return {
        dispatched: false,
        skippedReason: 'unchanged_hash',
        transportUsed: transport,
        pidSource: pidCtx.source,
        pid: pidCtx.pid,
      };
    }

    // If PID or transport switched mid-session, clear the old slot cleanly first
    if (
      this.lastPidContext &&
      this.lastTransport &&
      (this.lastPidContext.pid !== pidCtx.pid || this.lastTransport !== transport)
    ) {
      await this.clearPreviousSlot(this.lastTransport, this.lastPidContext.pid);
    }

    if (transport === 'ipc') {
      const ack = await this.options.ipc.setActivity(pidCtx.pid, wireActivity);
      this.logIpcAck(pidCtx, wireActivity.application_id, ack);
      if (ack.ok) {
        this.lastHash = nextHash;
        this.lastTransport = 'ipc';
        this.lastPidContext = pidCtx;
      }
      return {
        dispatched: ack.ok,
        transportUsed: 'ipc',
        pidSource: pidCtx.source,
        pid: pidCtx.pid,
        ipcAck: ack,
      };
    }

    // Fallback when Discord IPC pipe is unavailable: dispatch via Engine B
    // (the Engine B bridge runs EngineBAssetTokenResolver before LOCAL_ACTIVITY_UPDATE).
    await this.options.engineB.dispatchLocalActivityUpdate(pidCtx.pid, wireActivity);
    this.lastHash = nextHash;
    this.lastTransport = 'engine-b';
    this.lastPidContext = pidCtx;

    return {
      dispatched: true,
      transportUsed: 'engine-b',
      pidSource: pidCtx.source,
      pid: pidCtx.pid,
    };
  }

  async clearActiveSession(): Promise<void> {
    if (this.lastTransport && this.lastPidContext) {
      await this.clearPreviousSlot(this.lastTransport, this.lastPidContext.pid);
    }
    this.lastHash = null;
    this.lastTransport = null;
    this.lastPidContext = null;
  }

  invalidateHash(): void {
    this.lastHash = null;
  }

  private async clearPreviousSlot(
    transport: 'ipc' | 'engine-b',
    pid: number,
  ): Promise<void> {
    try {
      if (transport === 'ipc' && this.options.ipc.isConnected()) {
        await this.options.ipc.clearActivity(pid);
      } else if (transport === 'engine-b' && this.options.engineB.isConnected()) {
        await this.options.engineB.clearLocalActivity(pid);
      }
    } catch {
      // Best-effort cleanup on disconnect or PID handoff
    }
  }

  private logIpcAck(
    pidCtx: ActivePidContext,
    appId: string,
    ack: IpcSetActivityAck,
  ): void {
    if (!ack.ok || ack.evt === 'ERROR') {
      this.options.onDiagnostics?.({
        level: 'warn',
        message: 'Discord IPC SET_ACTIVITY returned ERROR frame',
        meta: {
          appId,
          pid: pidCtx.pid,
          pidSource: pidCtx.source,
          errorCode: ack.errorCode,
          errorMessage: ack.errorMessage,
        },
      });
      return;
    }

    this.options.onDiagnostics?.({
      level: 'info',
      message: 'Discord IPC SET_ACTIVITY acknowledged',
      meta: {
        appId,
        pid: pidCtx.pid,
        pidSource: pidCtx.source,
        returnedAssets: ack.returnedAssets ?? null,
      },
    });
  }
}
```

---

## 5. Wiring Into `DualEngineRouter`, `HardenedDiscordIpc` & Engine B Snippet

Apply these focused updates without expanding existing files past 300 LOC:

1. **In `HardenedDiscordIpc` (`SET_ACTIVITY`):**
   - Accept an explicit `pid: number` parameter in `setActivity(pid, activity)` instead of hardcoding `process.pid`.
   - Parse the response frame returned on `\\.\pipe\discord-ipc-0..9`:
     - If `frame.evt === 'ERROR'`, return `{ ok: false, evt: 'ERROR', errorCode: frame.data?.code, errorMessage: frame.data?.message }` and emit it to your persistent logger.
     - On success, return `{ ok: true, returnedAssets: frame.data?.assets ?? null }` so the Live Signal Inspector can immediately verify whether Discord accepted or stripped `assets`.
2. **In `DualEngineRouter`:**
   - Keep UI preview icon resolution (`resolveGameIconUrl`) strictly inside the Studio renderer—never pass `cdn.discordapp.com/app-icons/...` URLs into `wireActivity.assets.large_image`.
   - On game start:
     1. Start Engine B (`RunningGameStore` + priority hooks) **or** Engine A (`stub-stager` with dwell guard) first so the authoritative `pid` is known.
     2. Call `await sessionDispatchCoordinator.dispatchActivity(wireActivity)`.
   - On Engine B connect/disconnect mid-session:
     - Call `await sessionDispatchCoordinator.dispatchActivity(currentWireActivity, { force: true })` so the coordinator cleanly hands off from `electron`/`engine-a` PID to the `engine-b` synthetic PID (or back) without leaving a ghost card behind.
3. **In Engine B's Console Bridge Snippet (`LOCAL_ACTIVITY_UPDATE` fallback path):**
   - Wrap Discord's internal `ApplicationAssetUtils.fetchAssetIds` inside `EngineBAssetTokenResolver` so any custom external `https://` URLs are converted to `mp:external/...` tokens before `FluxDispatcher.dispatch({ type: 'LOCAL_ACTIVITY_UPDATE', ... })`.
   - When `HardenedDiscordIpc` is connected, Engine B **only** manages `RunningGameStore` + the 5-store priority hooks and **does not** emit a competing `LOCAL_ACTIVITY_UPDATE` that could overwrite IPC `assets`.

---

## 6. Unit Tests: `src/native-engine/__tests__/session-dispatch-coordinator.test.ts`

Create `src/native-engine/__tests__/session-dispatch-coordinator.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import {
  EngineBAssetTokenResolver,
  sanitizeWireAssets,
  type DiscordWireActivity,
} from '../activity-asset-sanitizer';
import {
  SessionDispatchCoordinator,
  type EngineBDispatchTransport,
  type IpcDispatchTransport,
} from '../session-dispatch-coordinator';

describe('activity-asset-sanitizer', () => {
  it('strips Discord CDN app-icons URLs, SVGs, and unuploaded keys while keeping valid external URLs', () => {
    expect(
      sanitizeWireAssets({
        large_image: 'https://cdn.discordapp.com/app-icons/356875221078245376/abc.png',
        large_text: 'VALORANT',
      }),
    ).toBeUndefined();

    expect(
      sanitizeWireAssets({
        large_image: 'https://example.com/icon.svg',
        large_text: 'SVG blocked',
      }),
    ).toBeUndefined();

    expect(
      sanitizeWireAssets({
        large_image: 'custom_unuploaded_key',
        large_text: 'Should strip under official App ID',
      }),
    ).toBeUndefined();

    expect(
      sanitizeWireAssets(
        {
          large_image: 'https://assets.example.com/maps/ascent.webp',
          large_text: 'Ascent',
          small_image: 'x', // ignored because unuploaded
          small_text: 'a',  // too short (< 2 chars)
        },
        { allowUploadedAssetKeys: false },
      ),
    ).toEqual({
      large_image: 'https://assets.example.com/maps/ascent.webp',
      large_text: 'Ascent',
    });
  });

  it('memoizes ApplicationAssetUtils.fetchAssetIds and omits failed external URLs', async () => {
    const fetchAssetIds = vi
      .fn()
      .mockResolvedValueOnce(['mp:external/resolved-hash-1'])
      .mockRejectedValueOnce(new Error('network fail'));

    const resolver = new EngineBAssetTokenResolver(fetchAssetIds);

    const first = await resolver.resolveForLocalActivityUpdate('356875221078245376', {
      large_image: 'https://assets.example.com/maps/ascent.png',
      large_text: 'Ascent',
    });
    const second = await resolver.resolveForLocalActivityUpdate('356875221078245376', {
      large_image: 'https://assets.example.com/maps/ascent.png',
      large_text: 'Ascent',
    });

    expect(first).toEqual({
      large_image: 'mp:external/resolved-hash-1',
      large_text: 'Ascent',
    });
    expect(second).toEqual(first);
    expect(fetchAssetIds).toHaveBeenCalledTimes(1);

    // Failed fetch omits broken asset instead of leaking raw https:// URL
    const failed = await resolver.resolveForLocalActivityUpdate('356875221078245376', {
      large_image: 'https://assets.example.com/maps/broken.png',
      large_text: 'Broken',
    });
    expect(failed).toBeUndefined();
  });
});

describe('SessionDispatchCoordinator', () => {
  const baseActivity: DiscordWireActivity = {
    application_id: '356875221078245376',
    name: 'VALORANT',
    type: 0,
    details: 'Competitive — Ascent',
    state: '8 - 6',
    assets: {
      large_image: 'https://cdn.discordapp.com/app-icons/356875221078245376/hash.png',
      large_text: 'VALORANT',
    },
  };

  it('prefers Engine B PID over Engine A and Electron, sanitizes assets, and hash-gates repeats', async () => {
    const ipc: IpcDispatchTransport = {
      isConnected: () => true,
      setActivity: vi.fn().mockResolvedValue({ ok: true, returnedAssets: null }),
      clearActivity: vi.fn().mockResolvedValue(undefined),
    };
    const engineB: EngineBDispatchTransport = {
      isConnected: () => true,
      getSyntheticPid: () => 915001,
      dispatchLocalActivityUpdate: vi.fn().mockResolvedValue(undefined),
      clearLocalActivity: vi.fn().mockResolvedValue(undefined),
    };
    const diagnostics = vi.fn();

    const coordinator = new SessionDispatchCoordinator({
      ipc,
      engineB,
      engineA: { getActiveStubPid: () => 4242 },
      electronPid: 1111,
      onDiagnostics: diagnostics,
    });

    const first = await coordinator.dispatchActivity(baseActivity);
    expect(first.dispatched).toBe(true);
    expect(first.transportUsed).toBe('ipc');
    expect(first.pidSource).toBe('engine-b');
    expect(first.pid).toBe(915001);

    // Engine B must NOT overwrite valid IPC presence with LOCAL_ACTIVITY_UPDATE
    expect(engineB.dispatchLocalActivityUpdate).not.toHaveBeenCalled();

    // CDN app-icons URL must be omitted so Discord renders official catalog icon live
    const sentActivity = vi.mocked(ipc.setActivity).mock.calls[0]?.[1];
    expect(sentActivity?.assets).toBeUndefined();

    // Identical second call is hash-gated
    const repeat = await coordinator.dispatchActivity(baseActivity);
    expect(repeat.dispatched).toBe(false);
    expect(repeat.skippedReason).toBe('unchanged_hash');
    expect(ipc.setActivity).toHaveBeenCalledTimes(1);
    expect(diagnostics).toHaveBeenCalledTimes(1);
  });

  it('falls back to Engine A stub PID when Engine B disconnects and clears old PID cleanly', async () => {
    let engineBConnected = true;
    const ipc: IpcDispatchTransport = {
      isConnected: () => true,
      setActivity: vi.fn().mockResolvedValue({ ok: true, returnedAssets: null }),
      clearActivity: vi.fn().mockResolvedValue(undefined),
    };
    const engineB: EngineBDispatchTransport = {
      isConnected: () => engineBConnected,
      getSyntheticPid: () => (engineBConnected ? 915001 : null),
      dispatchLocalActivityUpdate: vi.fn().mockResolvedValue(undefined),
      clearLocalActivity: vi.fn().mockResolvedValue(undefined),
    };

    const coordinator = new SessionDispatchCoordinator({
      ipc,
      engineB,
      engineA: { getActiveStubPid: () => 4242 },
      electronPid: 1111,
    });

    await coordinator.dispatchActivity(baseActivity);
    engineBConnected = false;

    const handoff = await coordinator.dispatchActivity(baseActivity);
    expect(handoff.dispatched).toBe(true);
    expect(handoff.pidSource).toBe('engine-a');
    expect(handoff.pid).toBe(4242);
    expect(ipc.clearActivity).toHaveBeenCalledWith(915001);
    expect(ipc.setActivity).toHaveBeenLastCalledWith(4242, expect.any(Object));
  });

  it('uses Engine B LOCAL_ACTIVITY_UPDATE fallback only when IPC is disconnected', async () => {
    const ipc: IpcDispatchTransport = {
      isConnected: () => false,
      setActivity: vi.fn(),
      clearActivity: vi.fn(),
    };
    const engineB: EngineBDispatchTransport = {
      isConnected: () => true,
      getSyntheticPid: () => 915001,
      dispatchLocalActivityUpdate: vi.fn().mockResolvedValue(undefined),
      clearLocalActivity: vi.fn().mockResolvedValue(undefined),
    };

    const coordinator = new SessionDispatchCoordinator({
      ipc,
      engineB,
      engineA: { getActiveStubPid: () => null },
      electronPid: 1111,
    });

    const res = await coordinator.dispatchActivity(baseActivity);
    expect(res.dispatched).toBe(true);
    expect(res.transportUsed).toBe('engine-b');
    expect(engineB.dispatchLocalActivityUpdate).toHaveBeenCalledWith(
      915001,
      expect.objectContaining({ application_id: '356875221078245376' }),
    );
  });
});
```

---

## 7. Acceptance Criteria & Mandatory Verification Gate

Phase 5 is complete only when:
- [ ] `activity-asset-sanitizer.ts` and `session-dispatch-coordinator.ts` are each `< 250 LOC`, strictly typed, and pass `pnpm run audit:safety`.
- [ ] `HardenedDiscordIpc` binds `SET_ACTIVITY` to the resolved `pid` (`engine-b` > `engine-a` > `electron`) and logs `SET_ACTIVITY` `ERROR` frames and `data.assets`.
- [ ] Default official game icons omit `assets.large_image` (and empty `assets`), `cdn.discordapp.com/app-icons/...` URLs are rejected, and Engine B never overwrites valid IPC `assets`.
- [ ] Repeated unchanged payloads are suppressed via SHA-256 hash-gating.
- [ ] The full verification gate passes green:

```bash
pnpm typecheck
pnpm test
pnpm run release:verify:v4
pnpm run validate:packs
pnpm build
```
