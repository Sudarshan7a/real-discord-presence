import { create } from 'zustand';
import {
  clampDiscordString,
  composeActivity,
  type ComposedActivityResult,
} from '@shared/activity-composer';
import {
  type GameActivityPack,
  isStrictHttpsUrl,
  isValidAssetRef,
  type StatusDisplayType,
} from '@shared/pack-schema';
import type { SanitizedActivityPayload } from '@shared/types';

export interface CustomButtonDraft {
  label: string;
  url: string;
}

export type DraftTimerMode = 'session' | 'activity' | 'countdown';

export interface ComposerDraftState {
  gameId: string | null;
  activityId: string | null;
  slotOverrides: Record<string, string>;
  partyCurrent: number;
  partyMax: number;
  statusDisplayType: StatusDisplayType;
  detailsUrl: string;
  stateUrl: string;
  largeImageOverride: string;
  largeUrl: string;
  smallImageOverride: string;
  smallUrl: string;
  buttons: CustomButtonDraft[];
  timerMode: DraftTimerMode;
  countdownMinutes: number;
  resetActivityTimerOnApply: boolean;
  lastAppliedSignature: string | null;

  loadFromPack: (pack: GameActivityPack, preferredActivityId?: string) => void;
  selectActivity: (pack: GameActivityPack, activityId: string) => void;
  setSlotValue: (slotId: string, value: string) => void;
  setPartySize: (current: number, max?: number) => void;
  setStatusDisplayType: (value: StatusDisplayType) => void;
  setDetailsUrl: (value: string) => void;
  setStateUrl: (value: string) => void;
  setLargeImageOverride: (value: string) => void;
  setLargeUrl: (value: string) => void;
  setSmallImageOverride: (value: string) => void;
  setSmallUrl: (value: string) => void;
  setButtons: (buttons: CustomButtonDraft[]) => void;
  setTimerMode: (mode: DraftTimerMode) => void;
  setCountdownMinutes: (minutes: number) => void;
  setResetActivityTimerOnApply: (reset: boolean) => void;
  markApplied: (signature: string) => void;
}

function defaultsForActivity(
  pack: GameActivityPack,
  activityId: string
): Pick<
  ComposerDraftState,
  | 'activityId'
  | 'slotOverrides'
  | 'partyCurrent'
  | 'partyMax'
  | 'statusDisplayType'
  | 'detailsUrl'
  | 'stateUrl'
  | 'timerMode'
> {
  const act = pack.activities.find((a) => a.id === activityId) ?? pack.activities[0];
  const slotOverrides: Record<string, string> = {};
  if (act) {
    for (const [id, slot] of Object.entries(act.slots)) {
      slotOverrides[id] = slot.defaultValue;
    }
  }
  return {
    activityId: act?.id ?? null,
    slotOverrides,
    partyCurrent: act?.party?.defaultCurrent ?? 1,
    partyMax: act?.party?.max ?? 4,
    statusDisplayType: act?.statusDisplayType ?? 0,
    detailsUrl: act?.urls?.detailsUrl ?? '',
    stateUrl: act?.urls?.stateUrl ?? '',
    timerMode: act?.timestampPolicy ?? 'activity',
  };
}

export const useComposerDraftStore = create<ComposerDraftState>((set, get) => ({
  gameId: null,
  activityId: null,
  slotOverrides: {},
  partyCurrent: 1,
  partyMax: 4,
  statusDisplayType: 0,
  detailsUrl: '',
  stateUrl: '',
  largeImageOverride: '',
  largeUrl: '',
  smallImageOverride: '',
  smallUrl: '',
  buttons: [],
  timerMode: 'activity',
  countdownMinutes: 30,
  resetActivityTimerOnApply: true,
  lastAppliedSignature: null,

  loadFromPack: (pack, preferredActivityId) => {
    const state = get();
    const targetId =
      preferredActivityId ??
      (state.gameId === pack.gameId ? state.activityId : null) ??
      pack.activities[0]?.id ??
      '';
    if (state.gameId === pack.gameId && state.activityId === targetId) return;
    const base = defaultsForActivity(pack, targetId);
    set({
      gameId: pack.gameId,
      ...base,
      largeImageOverride: '',
      largeUrl: '',
      smallImageOverride: '',
      smallUrl: '',
      buttons: [],
    });
  },

  selectActivity: (pack, activityId) => {
    const base = defaultsForActivity(pack, activityId);
    set({
      gameId: pack.gameId,
      ...base,
    });
  },

  setSlotValue: (slotId, value) =>
    set((s) => ({
      slotOverrides: { ...s.slotOverrides, [slotId]: value },
    })),

  setPartySize: (current, max) =>
    set((s) => {
      const nextMax = Math.max(1, Math.min(64, max ?? s.partyMax));
      const nextCurrent = Math.max(1, Math.min(nextMax, current));
      return { partyCurrent: nextCurrent, partyMax: nextMax };
    }),

  setStatusDisplayType: (statusDisplayType) => set({ statusDisplayType }),
  setDetailsUrl: (detailsUrl) => set({ detailsUrl }),
  setStateUrl: (stateUrl) => set({ stateUrl }),
  setLargeImageOverride: (largeImageOverride) => set({ largeImageOverride }),
  setLargeUrl: (largeUrl) => set({ largeUrl }),
  setSmallImageOverride: (smallImageOverride) => set({ smallImageOverride }),
  setSmallUrl: (smallUrl) => set({ smallUrl }),
  setButtons: (buttons) => set({ buttons: buttons.slice(0, 2) }),
  setTimerMode: (timerMode) => set({ timerMode }),
  setCountdownMinutes: (countdownMinutes) =>
    set({ countdownMinutes: Math.max(1, Math.min(720, countdownMinutes)) }),
  setResetActivityTimerOnApply: (resetActivityTimerOnApply) =>
    set({ resetActivityTimerOnApply }),
  markApplied: (lastAppliedSignature) => set({ lastAppliedSignature }),
}));

export function buildComposedDraft(
  pack: GameActivityPack,
  draft: ComposerDraftState,
  nowMs: number,
  sessionStartedAtMs: number | null,
  activityStartedAtMs: number | null
): ComposedActivityResult & {
  payload: SanitizedActivityPayload & {
    large_url?: string;
    small_url?: string;
  };
  signature: string;
} {
  const activityId = draft.activityId ?? pack.activities[0]?.id ?? '';
  const startMs =
    draft.timerMode === 'session'
      ? (sessionStartedAtMs ?? nowMs)
      : (activityStartedAtMs ?? nowMs);

  const composed = composeActivity({
    pack,
    activityId,
    slotOverrides: draft.slotOverrides,
    partyCurrent: draft.partyCurrent,
    startTimestamp: Math.floor(startMs / 1000),
    countdownSeconds: draft.countdownMinutes * 60,
    nowMs,
  });

  const payload: SanitizedActivityPayload & {
    large_url?: string;
    small_url?: string;
  } = {
    ...composed.payload,
    status_display_type: draft.statusDisplayType,
  };

  if (draft.timerMode === 'countdown') {
    const endSec = Math.floor(nowMs / 1000) + draft.countdownMinutes * 60;
    payload.timestamps = { end: endSec };
  } else {
    payload.timestamps = { start: Math.floor(startMs / 1000) };
  }

  if (payload.party && !composed.soloLocked) {
    payload.party = {
      ...payload.party,
      size: [
        Math.max(1, Math.min(draft.partyMax, draft.partyCurrent)),
        Math.max(1, draft.partyMax),
      ],
    };
  }

  const trimmedDetailsUrl = draft.detailsUrl.trim();
  if (trimmedDetailsUrl) {
    if (isStrictHttpsUrl(trimmedDetailsUrl)) payload.details_url = trimmedDetailsUrl;
    else delete payload.details_url;
  }

  const trimmedStateUrl = draft.stateUrl.trim();
  if (trimmedStateUrl) {
    if (isStrictHttpsUrl(trimmedStateUrl)) payload.state_url = trimmedStateUrl;
    else delete payload.state_url;
  }

  if (draft.largeImageOverride.trim() && isValidAssetRef(draft.largeImageOverride)) {
    payload.assets = {
      ...(payload.assets ?? {}),
      large_image: draft.largeImageOverride.trim(),
    };
  }
  if (draft.smallImageOverride.trim() && isValidAssetRef(draft.smallImageOverride)) {
    payload.assets = {
      ...(payload.assets ?? {}),
      small_image: draft.smallImageOverride.trim(),
    };
  }

  if (draft.largeUrl.trim() && isStrictHttpsUrl(draft.largeUrl.trim())) {
    payload.large_url = draft.largeUrl.trim();
  }
  if (draft.smallUrl.trim() && isStrictHttpsUrl(draft.smallUrl.trim())) {
    payload.small_url = draft.smallUrl.trim();
  }

  const validButtons = draft.buttons
    .filter((b) => b.label.trim().length > 0 && isStrictHttpsUrl(b.url.trim()))
    .slice(0, 2)
    .map((b) => ({
      label: (clampDiscordString(b.label) ?? b.label.trim()).slice(0, 32),
      url: b.url.trim(),
    }));
  if (validButtons.length > 0) {
    payload.buttons = validButtons;
  }

  const signature = JSON.stringify({
    gameId: pack.gameId,
    activityId,
    details: payload.details,
    state: payload.state,
    status_display_type: payload.status_display_type,
    party: payload.party?.size,
    details_url: payload.details_url,
    state_url: payload.state_url,
    large: payload.assets?.large_image,
    small: payload.assets?.small_image,
    buttons: payload.buttons,
    timerMode: draft.timerMode,
  });

  return {
    ...composed,
    payload,
    signature,
  };
}
