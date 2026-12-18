import {
  ComposableActivityTemplate,
  GameActivityPack,
  isStrictHttpsUrl,
  isValidAssetRef,
} from './pack-schema';
import type { SanitizedActivityPayload } from './types';

export interface ComposeActivityInput {
  pack: GameActivityPack;
  activityId: string;
  slotOverrides?: Record<string, string>;
  partyCurrent?: number;
  startTimestamp?: number;
  endTimestamp?: number;
  countdownSeconds?: number;
  nowMs?: number;
}

export interface ComposedActivityResult {
  payload: SanitizedActivityPayload;
  resolvedSlots: Record<string, string>;
  soloLocked: boolean;
  activity: ComposableActivityTemplate;
}

const TEMPLATE_TOKEN_RE = /\{\{([a-zA-Z0-9_-]+)\}\}/g;
export const RAW_IPV4_RE = /\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/;

export function containsRawIpv4(value: string): boolean {
  return RAW_IPV4_RE.test(value);
}

function collapseSeparatorsAndTrim(raw: string): string {
  return raw
    .replace(/\s*([·|—/])\s*(?:\1\s*)+/g, ' $1 ')
    .replace(/^\s*[·|—-]\s*/, '')
    .replace(/\s*[·|—-]\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function clampDiscordString(raw: string): string | undefined {
  const collapsed = collapseSeparatorsAndTrim(raw);
  if (!collapsed) return undefined;
  if (collapsed.length === 1) return `${collapsed} `;
  if (collapsed.length > 128) return `${collapsed.slice(0, 125)}...`;
  return collapsed;
}

function interpolateTemplateSlots(
  template: string,
  activity: ComposableActivityTemplate,
  overrides: Record<string, string>
): string {
  return template.replace(TEMPLATE_TOKEN_RE, (_m, slotId: string) => {
    const val = overrides[slotId] ?? activity.slots[slotId]?.defaultValue ?? '';
    return val.trim();
  });
}

export function composeActivity(input: ComposeActivityInput): ComposedActivityResult {
  const activity =
    input.pack.activities.find((a) => a.id === input.activityId) ?? input.pack.activities[0];
  if (!activity) {
    throw new Error(`Pack "${input.pack.gameId}" contains no activities.`);
  }

  const overrides = input.slotOverrides ?? {};
  const resolvedSlots: Record<string, string> = {};
  for (const [slotId, slot] of Object.entries(activity.slots)) {
    resolvedSlots[slotId] = overrides[slotId] ?? slot.defaultValue ?? '';
  }
  for (const [k, v] of Object.entries(overrides)) {
    if (!(k in resolvedSlots)) resolvedSlots[k] = v;
  }

  const details = clampDiscordString(
    interpolateTemplateSlots(activity.detailsTemplate, activity, overrides)
  );
  const state = clampDiscordString(
    interpolateTemplateSlots(activity.stateTemplate, activity, overrides)
  );

  const payload: SanitizedActivityPayload = {
    type: 0,
    status_display_type: activity.statusDisplayType,
  };

  if (details) {
    payload.details = details;
    if (activity.urls?.detailsUrl && isStrictHttpsUrl(activity.urls.detailsUrl)) {
      payload.details_url = activity.urls.detailsUrl;
    }
  }
  if (state) {
    payload.state = state;
    if (activity.urls?.stateUrl && isStrictHttpsUrl(activity.urls.stateUrl)) {
      payload.state_url = activity.urls.stateUrl;
    }
  }

  const nowSec = Math.floor((input.nowMs ?? Date.now()) / 1000);
  if (activity.timestampPolicy === 'countdown') {
    const endSec = input.endTimestamp ?? nowSec + Math.max(60, input.countdownSeconds ?? 1800);
    payload.timestamps = { end: Math.floor(endSec) };
  } else {
    const startSec = input.startTimestamp ?? nowSec;
    if (Number.isFinite(startSec) && startSec > 0) {
      payload.timestamps = { start: Math.floor(startSec) };
    }
  }

  const assets: NonNullable<SanitizedActivityPayload['assets']> = {};
  if (isValidAssetRef(activity.assets.largeImage)) {
    assets.large_image = activity.assets.largeImage.trim();
    const lt = clampDiscordString(activity.assets.largeText ?? input.pack.title);
    if (lt) assets.large_text = lt;
  }
  if (activity.assets.smallImage && isValidAssetRef(activity.assets.smallImage)) {
    assets.small_image = activity.assets.smallImage.trim();
    if (activity.assets.smallText) {
      const st = clampDiscordString(activity.assets.smallText);
      if (st) assets.small_text = st;
    }
  }
  if (Object.keys(assets).length > 0) {
    payload.assets = assets;
  }

  const soloList = activity.party?.soloRequiredOptions ?? [];
  const soloLocked =
    soloList.length > 0 &&
    Object.values(resolvedSlots).some((val) => soloList.includes(val));

  if (activity.party && !soloLocked) {
    const max = Math.max(1, Math.floor(activity.party.max));
    const current = Math.max(
      1,
      Math.min(max, Math.floor(input.partyCurrent ?? activity.party.defaultCurrent))
    );
    payload.party = {
      id: `${input.pack.gameId}-${activity.id}`,
      size: [current, max],
    };
  }

  return {
    payload,
    resolvedSlots,
    soloLocked,
    activity,
  };
}
