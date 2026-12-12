import { RawActivityInput, SanitizedActivityPayload } from '../shared/types';

function cleanText(value?: string): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  if (trimmed.length === 1) return `${trimmed} `;
  return trimmed.slice(0, 128);
}

function cleanImage(value?: string): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 256) return undefined;
  if (trimmed.startsWith('http://')) return undefined;
  return trimmed;
}

export function sanitizeActivity(input: RawActivityInput): SanitizedActivityPayload {
  const activity: SanitizedActivityPayload = {
    type: input.type ?? 0,
  };

  const details = cleanText(input.details);
  const state = cleanText(input.state);
  if (details) activity.details = details;
  if (state) activity.state = state;

  if (input.startTimestamp !== undefined || input.endTimestamp !== undefined) {
    const timestamps: { start?: number; end?: number } = {};
    if (typeof input.startTimestamp === 'number' && Number.isFinite(input.startTimestamp) && input.startTimestamp > 0) {
      timestamps.start = Math.floor(input.startTimestamp);
    }
    if (
      typeof input.endTimestamp === 'number' &&
      Number.isFinite(input.endTimestamp) &&
      input.endTimestamp > 0 &&
      (timestamps.start === undefined || input.endTimestamp > timestamps.start)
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
    }
    if (smallImage) {
      assets.small_image = smallImage;
      const smallText = cleanText(input.smallText);
      if (smallText) assets.small_text = smallText;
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
      .filter((b) => {
        if (!b.label || b.label.trim().length === 0) return false;
        try {
          const parsed = new URL(b.url);
          return parsed.protocol === 'https:' || parsed.protocol === 'http:';
        } catch {
          return false;
        }
      })
      .slice(0, 2)
      .map((b) => ({
        label: b.label.trim().slice(0, 32),
        url: b.url.trim().slice(0, 512),
      }));

    if (validButtons.length > 0) {
      activity.buttons = validButtons;
    }
  }

  return activity;
}
