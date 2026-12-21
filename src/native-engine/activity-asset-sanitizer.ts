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
