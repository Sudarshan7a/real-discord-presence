import { isAllowedC6Url } from '../../shared/dossier-schema';
import type { TelemetryBus } from '../telemetry-bus';

export const C6_MIN_CACHE_TTL_MS = 5 * 60 * 1000;

export interface C6QuerySpec {
  packId: string;
  handle: string;
  url: string;
  headers?: Record<string, string>;
  mapResponse: (json: unknown) => Record<string, unknown>;
}

interface CacheEntry {
  fields: Record<string, unknown>;
  expiresAtMs: number;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export class C6LadderClient {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly backoffUntil = new Map<string, number>();
  private readonly consecutiveErrors = new Map<string, number>();
  private readonly fetchImpl: FetchLike;

  constructor(
    private readonly bus: TelemetryBus,
    fetchImpl?: FetchLike
  ) {
    this.fetchImpl = fetchImpl ?? ((url, init) => fetch(url, init));
  }

  public async query(
    spec: C6QuerySpec,
    nowMs = Date.now()
  ): Promise<{ ok: boolean; fromCache: boolean; blockedReason?: string; fields?: Record<string, unknown> }> {
    if (!isAllowedC6Url(spec.url)) {
      return { ok: false, fromCache: false, blockedReason: `Host not in C6 allowlist: ${spec.url}` };
    }

    const cacheKey = `${spec.packId}:${spec.handle.toLowerCase()}`;
    const cached = this.cache.get(cacheKey);
    if (cached && nowMs < cached.expiresAtMs) {
      this.bus.publish({
        packId: spec.packId,
        channel: 'C6',
        tsMs: nowMs,
        ttlMs: C6_MIN_CACHE_TTL_MS,
        source: 'c6-cache',
        fields: cached.fields,
      });
      return { ok: true, fromCache: true, fields: cached.fields };
    }

    const host = new URL(spec.url).hostname;
    const waitUntil = this.backoffUntil.get(host) ?? 0;
    if (nowMs < waitUntil) {
      return { ok: false, fromCache: false, blockedReason: `Rate limited until ${waitUntil}` };
    }

    try {
      const res = await this.fetchImpl(spec.url, {
        method: 'GET',
        headers: {
          'User-Agent': 'GamePresenceLauncher/4.0',
          ...(spec.headers ?? {}),
        },
      });

      if (res.status === 429 || res.status >= 500) {
        const retryHeader = res.headers.get('retry-after');
        const retrySec = retryHeader && /^\d+$/.test(retryHeader) ? Number(retryHeader) : null;
        const errs = (this.consecutiveErrors.get(host) ?? 0) + 1;
        this.consecutiveErrors.set(host, errs);
        const delayMs = retrySec !== null ? retrySec * 1000 : Math.min(300_000, 5_000 * 2 ** (errs - 1));
        this.backoffUntil.set(host, nowMs + delayMs);
        return { ok: false, fromCache: false, blockedReason: `HTTP ${res.status} (backoff ${delayMs}ms)` };
      }

      if (!res.ok) {
        return { ok: false, fromCache: false, blockedReason: `HTTP ${res.status}` };
      }

      this.consecutiveErrors.set(host, 0);
      const data: unknown = await res.json();
      const mapped = spec.mapResponse(data);
      this.cache.set(cacheKey, {
        fields: mapped,
        expiresAtMs: nowMs + C6_MIN_CACHE_TTL_MS,
      });

      this.bus.publish({
        packId: spec.packId,
        channel: 'C6',
        tsMs: nowMs,
        ttlMs: C6_MIN_CACHE_TTL_MS,
        source: `c6:${host}`,
        fields: mapped,
      });

      return { ok: true, fromCache: false, fields: mapped };
    } catch (err) {
      return {
        ok: false,
        fromCache: false,
        blockedReason: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
