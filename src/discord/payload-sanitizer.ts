import {
  ASSET_KEY_RE,
  DISCORD_ASSET_MAX_LENGTH,
  DISCORD_SNOWFLAKE_RE,
  isDiscordCdnUrl,
} from '../shared/discord-assets';
import {
  ActivityType,
  RawActivityInput,
  SanitizedActivityPayload,
  StatusDisplayType,
} from '../shared/types';

const VALID_ACTIVITY_TYPES = new Set<ActivityType>([0, 2, 3, 5]);
const VALID_STATUS_DISPLAY_TYPES = new Set<StatusDisplayType>([0, 1, 2]);

function cleanText(value?: string): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  if (trimmed.length === 1) return `${trimmed} `;
  return trimmed.slice(0, 128);
}

function cleanUrl(value?: string): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 512) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    return trimmed;
  } catch {
    return undefined;
  }
}

function cleanImage(value?: string): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > DISCORD_ASSET_MAX_LENGTH) return undefined;
  if (/^mp:/i.test(trimmed)) return trimmed;
  if (DISCORD_SNOWFLAKE_RE.test(trimmed)) return trimmed;
  if (trimmed.startsWith('http://')) return undefined;
  if (trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') return undefined;
    } catch {
      return undefined;
    }
    // Discord CDN URLs (app-icons/app-assets) are rejected or render blank as wire
    // asset images; omit them so Discord falls back to the app's official icon.
    return isDiscordCdnUrl(trimmed) ? undefined : trimmed;
  }
  return ASSET_KEY_RE.test(trimmed) ? trimmed : undefined;
}

export function sanitizeActivity(input: RawActivityInput): SanitizedActivityPayload {
  const activityType: ActivityType =
    input.type !== undefined && VALID_ACTIVITY_TYPES.has(input.type) ? input.type : 0;

  const activity: SanitizedActivityPayload = {
    type: activityType,
  };

  const name = cleanText(input.name);
  if (name) activity.name = name;

  if (
    input.statusDisplayType !== undefined &&
    VALID_STATUS_DISPLAY_TYPES.has(input.statusDisplayType)
  ) {
    activity.status_display_type = input.statusDisplayType;
  }

  const details = cleanText(input.details);
  const state = cleanText(input.state);
  if (details) {
    activity.details = details;
    const detailsUrl = cleanUrl(input.detailsUrl);
    if (detailsUrl) activity.details_url = detailsUrl;
  }
  if (state) {
    activity.state = state;
    const stateUrl = cleanUrl(input.stateUrl);
    if (stateUrl) activity.state_url = stateUrl;
  }

  if (input.startTimestamp !== undefined || input.endTimestamp !== undefined) {
    const timestamps: { start?: number; end?: number } = {};
    if (
      typeof input.startTimestamp === 'number' &&
      Number.isFinite(input.startTimestamp) &&
      input.startTimestamp > 0
    ) {
      timestamps.start = Math.floor(input.startTimestamp);
    }
    if (
      typeof input.endTimestamp === 'number' &&
      Number.isFinite(input.endTimestamp) &&
      input.endTimestamp > 0 &&
      (timestamps.start === undefined || Math.floor(input.endTimestamp) > timestamps.start)
    ) {
      timestamps.end = Math.floor(input.endTimestamp);
    }
    if (timestamps.start !== undefined || timestamps.end !== undefined) {
      activity.timestamps = timestamps;
    }
  }

  const largeImage = cleanImage(input.largeImage);
  const smallImage = cleanImage(input.smallImage);
  if (largeImage || smallImage) {
    const assets: NonNullable<SanitizedActivityPayload['assets']> = {};
    if (largeImage) {
      assets.large_image = largeImage;
      const largeText = cleanText(input.largeText);
      if (largeText) assets.large_text = largeText;
      const largeUrl = cleanUrl(input.largeUrl);
      if (largeUrl) assets.large_url = largeUrl;
    }
    if (smallImage) {
      assets.small_image = smallImage;
      const smallText = cleanText(input.smallText);
      if (smallText) assets.small_text = smallText;
      const smallUrl = cleanUrl(input.smallUrl);
      if (smallUrl) assets.small_url = smallUrl;
    }
    activity.assets = assets;
  }

  if (input.partySize) {
    const [cur, max] = input.partySize;
    if (Number.isInteger(cur) && Number.isInteger(max) && cur >= 1 && max >= cur) {
      activity.party = {
        id: 'presence-party',
        size: [cur, max],
      };
    }
  }

  if (input.buttons && input.buttons.length > 0) {
    const validButtons = input.buttons
      .filter((b) => Boolean(b.label && b.label.trim().length > 0 && cleanUrl(b.url)))
      .slice(0, 2)
      .map((b) => ({
        label: b.label.trim().slice(0, 32),
        url: b.url.trim(),
      }));

    if (validButtons.length > 0) {
      activity.buttons = validButtons;
    }
  }

  return activity;
}
