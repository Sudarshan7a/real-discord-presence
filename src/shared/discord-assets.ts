import { BUNDLED_APP_ICONS_BY_APP_ID, BUNDLED_PORTAL_ASSETS } from './bundled-icons';

export const DISCORD_ASSET_MAX_LENGTH = 300;
export const DISCORD_SNOWFLAKE_RE = /^\d{15,22}$/;
export const ASSET_KEY_RE = /^[a-zA-Z0-9_-]+$/;

const MP_PREFIX_RE = /^mp:/i;
const HTTP_URL_RE = /^https?:\/\//i;
const DISCORD_APP_ASSET_URL_RE =
  /^https:\/\/cdn\.discordapp\.com\/app-assets\/\d+\/(\d{15,22})\.(?:png|jpe?g|webp|gif)(?:\?.*)?$/i;

export function isDiscordCdnUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return (
      host === 'discordapp.com' ||
      host.endsWith('.discordapp.com') ||
      host === 'discordapp.net' ||
      host.endsWith('.discordapp.net')
    );
  } catch {
    return false;
  }
}

export function isOfficialAppId(appId?: string | null): boolean {
  const clean = appId?.trim();
  return Boolean(clean && (BUNDLED_APP_ICONS_BY_APP_ID[clean] || BUNDLED_PORTAL_ASSETS[clean]));
}

export function isVerifiedPortalAssetKey(key: string, appId?: string | null): boolean {
  const clean = appId?.trim();
  const portal = clean ? BUNDLED_PORTAL_ASSETS[clean] : undefined;
  return Boolean(portal && Object.prototype.hasOwnProperty.call(portal, key));
}

/**
 * Resolves an image input into a safe official IPC (SET_ACTIVITY) wire value.
 * Discord accepts verified uploaded asset keys, mp: tokens, or external https://
 * URLs (auto-proxied by the local RPC server). Raw cdn.discordapp.com URLs and
 * unverified keys break rendering under official game App IDs, so they are
 * omitted (returned as undefined) to let Discord show the registered game icon.
 */
export function resolveIpcAssetRef(raw?: string | null, appId?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > DISCORD_ASSET_MAX_LENGTH) return undefined;
  if (MP_PREFIX_RE.test(trimmed)) return trimmed;
  if (isVerifiedPortalAssetKey(trimmed, appId)) return trimmed;
  if (HTTP_URL_RE.test(trimmed)) {
    if (!trimmed.toLowerCase().startsWith('https://')) return undefined;
    return isDiscordCdnUrl(trimmed) ? undefined : trimmed;
  }
  if (!ASSET_KEY_RE.test(trimmed)) return undefined;
  const cleanAppId = appId?.trim();
  if (cleanAppId && isOfficialAppId(cleanAppId)) return undefined;
  return trimmed;
}

/**
 * Resolves an image input for the Engine B Console Bridge (LOCAL_ACTIVITY_UPDATE).
 * Numeric snowflake asset IDs, mp: tokens, app-assets snowflakes, external https://
 * URLs (resolved by the bridge via ApplicationAssetUtils.fetchAssetIds), and valid
 * keys (verified portal keys for official App IDs) are forwarded.
 */
export function resolveBridgeAssetRef(raw?: string | null, appId?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > DISCORD_ASSET_MAX_LENGTH) return undefined;
  if (MP_PREFIX_RE.test(trimmed)) return trimmed;
  if (DISCORD_SNOWFLAKE_RE.test(trimmed)) return trimmed;
  const appAsset = DISCORD_APP_ASSET_URL_RE.exec(trimmed);
  if (appAsset?.[1]) return appAsset[1];
  if (HTTP_URL_RE.test(trimmed)) {
    if (!trimmed.toLowerCase().startsWith('https://')) return undefined;
    return isDiscordCdnUrl(trimmed) ? undefined : trimmed;
  }
  if (!ASSET_KEY_RE.test(trimmed)) return undefined;
  const cleanAppId = appId?.trim();
  if (cleanAppId && isOfficialAppId(cleanAppId) && !isVerifiedPortalAssetKey(trimmed, cleanAppId)) {
    return undefined;
  }
  return trimmed;
}
