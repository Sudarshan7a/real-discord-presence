import { sanitizeActivity } from '../discord/payload-sanitizer';
import { resolveIpcAssetRef } from '../shared/discord-assets';
import type {
  AppSettings,
  SanitizedActivityPayload,
  SavedGame,
  SessionSnapshot,
  TimerMode,
} from '../shared/types';
import { interpolateTemplate } from './template-engine';

export interface TimestampComputationInput {
  mode: TimerMode;
  offsetMinutes: number;
  countdownMinutes: number;
  existingStartTimestamp: number | null;
  preserveElapsedStart: boolean;
  nowMs?: number;
}

export function computeSessionTimestamps(
  input: TimestampComputationInput
): { startTimestamp: number | null; endTimestamp: number | null } {
  const nowSec = Math.floor((input.nowMs ?? Date.now()) / 1000);
  const offsetMin = Math.max(0, Math.min(1440, Math.floor(input.offsetMinutes)));
  const countdownMin = Math.max(1, Math.min(1440, Math.floor(input.countdownMinutes)));

  switch (input.mode) {
    case 'none':
      return { startTimestamp: null, endTimestamp: null };
    case 'offset':
      return { startTimestamp: nowSec - offsetMin * 60, endTimestamp: null };
    case 'countdown':
      return { startTimestamp: null, endTimestamp: nowSec + countdownMin * 60 };
    case 'progress':
      return { startTimestamp: nowSec, endTimestamp: nowSec + countdownMin * 60 };
    case 'elapsed':
    default:
      return {
        startTimestamp:
          input.preserveElapsedStart && input.existingStartTimestamp
            ? input.existingStartTimestamp
            : nowSec,
        endTimestamp: null,
      };
  }
}

export function buildPresencePayload(
  game: SavedGame,
  snapshot: SessionSnapshot,
  settings: AppSettings,
  now = new Date()
): SanitizedActivityPayload {
  const preset = game.presets.find((p) => p.id === snapshot.activePresetId);
  const totalSteps = Math.max(1, game.presets.length);
  const stepIndex =
    snapshot.stepIndex ?? (preset ? game.presets.indexOf(preset) + 1 : 1);

  const tplCtx = {
    now,
    game: game.name,
    region: settings.templateVars.region,
    rank: settings.templateVars.rank,
    step: stepIndex,
    totalSteps,
  };

  // Never send the Discord app-icons CDN URL as assets.large_image: omit it so
  // Discord renders the official application icon for the App ID automatically.
  const resolveLarge = (raw?: string | null): string | undefined =>
    resolveIpcAssetRef(raw, game.clientId);

  if (snapshot.status === 'paused' && snapshot.pauseReason === 'system_idle' && settings.idleAfk.behavior === 'afk_status') {
    return sanitizeActivity({
      name: game.customNameOverride,
      type: snapshot.activityType,
      statusDisplayType: snapshot.statusDisplayType,
      details: interpolateTemplate(settings.idleAfk.afkDetails, tplCtx),
      state: interpolateTemplate(settings.idleAfk.afkState, tplCtx),
      largeImage: resolveLarge(preset?.largeImageOverride ?? game.iconUrl),
      largeText: game.largeText ?? game.name,
    });
  }

  return sanitizeActivity({
    name: game.customNameOverride,
    type: snapshot.activityType,
    statusDisplayType: snapshot.statusDisplayType,
    details: interpolateTemplate(snapshot.details, tplCtx),
    detailsUrl: snapshot.detailsUrl ?? preset?.detailsUrl,
    state: interpolateTemplate(snapshot.state, tplCtx),
    stateUrl: snapshot.stateUrl ?? preset?.stateUrl,
    startTimestamp: snapshot.startTimestamp ?? undefined,
    endTimestamp: snapshot.endTimestamp ?? undefined,
    largeImage: resolveLarge(snapshot.largeImage ?? preset?.largeImageOverride ?? game.iconUrl),
    largeText: preset?.largeText ?? game.largeText ?? game.name,
    largeUrl: snapshot.largeUrl ?? preset?.largeUrl ?? game.largeUrl,
    smallImage: snapshot.smallImage ?? preset?.smallImage ?? game.smallImage ?? undefined,
    smallText: snapshot.smallText ?? preset?.smallText ?? game.smallText,
    smallUrl: snapshot.smallUrl ?? preset?.smallUrl ?? game.smallUrl,
    partySize: snapshot.partySize,
    buttons: snapshot.buttons ?? game.buttons,
  });
}
