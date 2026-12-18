import { clampDiscordString, composeActivity } from './activity-composer';
import {
  isStrictHttpsUrl,
  isValidAssetRef,
  type DetectedGameState,
  type GameActivityPack,
  type PresenceArbitrationState,
  type PriorityLevel,
} from '../shared/pack-schema';
import type {
  ArbitratorSnapshot,
  ManualActivityOverrides,
  SanitizedActivityPayload,
} from '../shared/types';

export type { ArbitratorSnapshot } from '../shared/types';

const PRIORITY_RANK: Record<PriorityLevel, number> = {
  MANUAL_LOCK: 0,
  NATIVE_YIELD: 1,
  DETECTOR_TIER_A: 2,
  DETECTOR_TIER_B: 3,
  DETECTOR_TIER_C: 4,
  DETECTOR_TIER_D: 5,
  SESSION_FLOW_FALLBACK: 6,
};

export interface PriorityArbitratorOptions {
  now?: () => number;
  graceWindowMs?: number;
  coalesceMs?: number;
  tierBBurstMs?: number;
  onPublishIpc?: (payload: SanitizedActivityPayload, state: ArbitratorSnapshot) => void | Promise<void>;
  onClearIpc?: () => void | Promise<void>;
  onChange?: (snapshot: ArbitratorSnapshot) => void;
}

function stableSlotsKey(slots: Record<string, string>): string {
  return JSON.stringify(
    Object.keys(slots)
      .sort()
      .map((k) => [k, slots[k]])
  );
}

export class PriorityArbitrator {
  private readonly nowFn: () => number;
  private readonly graceWindowMs: number;
  private readonly coalesceMs: number;
  private readonly tierBBurstMs: number;
  private readonly onPublishIpc?: PriorityArbitratorOptions['onPublishIpc'];
  private readonly onClearIpc?: PriorityArbitratorOptions['onClearIpc'];
  private readonly onChange?: PriorityArbitratorOptions['onChange'];

  private activePack: GameActivityPack | null = null;
  private activePriority: PriorityLevel = 'SESSION_FLOW_FALLBACK';
  private manualLocked = false;
  private yieldingToNative = false;
  private elevationMismatch = false;
  private sessionStartedAtMs: number | null = null;
  private activityStartedAtMs: number | null = null;
  private graceExpiresAt: number | null = null;
  private pendingCoalesceUntil: number | null = null;
  private lastPublishedAt: number | null = null;
  private currentState: DetectedGameState | null = null;
  private pendingSuggestion: DetectedGameState | null = null;
  private committedPayload: SanitizedActivityPayload | null = null;
  private soloLocked = false;
  private manualOverrides: ManualActivityOverrides | null = null;

  private readonly detectorStates = new Map<PriorityLevel, DetectedGameState>();
  private tierDCandidateKey: string | null = null;
  private tierBBurstTimer: NodeJS.Timeout | null = null;
  private tierBPending: DetectedGameState | null = null;
  private graceTimer: NodeJS.Timeout | null = null;
  private coalesceTimer: NodeJS.Timeout | null = null;
  private queuedIpcPayload: SanitizedActivityPayload | null = null;

  constructor(options: PriorityArbitratorOptions = {}) {
    this.nowFn = options.now ?? (() => Date.now());
    this.graceWindowMs = options.graceWindowMs ?? 90_000;
    this.coalesceMs = options.coalesceMs ?? 15_000;
    this.tierBBurstMs = options.tierBBurstMs ?? 2_000;
    this.onPublishIpc = options.onPublishIpc;
    this.onClearIpc = options.onClearIpc;
    this.onChange = options.onChange;
  }

  public getSnapshot(): ArbitratorSnapshot {
    return {
      activeGameId: this.activePack?.gameId ?? null,
      activePriority: this.activePriority,
      manualLocked: this.manualLocked,
      yieldingToNative: this.yieldingToNative,
      graceExpiresAt: this.graceExpiresAt,
      pendingCoalesceUntil: this.pendingCoalesceUntil,
      currentState: this.currentState ? { ...this.currentState } : null,
      lastPublishedAt: this.lastPublishedAt,
      sessionStartedAtMs: this.sessionStartedAtMs,
      activityStartedAtMs: this.activityStartedAtMs,
      pendingSuggestion: this.pendingSuggestion ? { ...this.pendingSuggestion } : null,
      elevationMismatch: this.elevationMismatch,
      committedPayload: this.committedPayload,
      soloLocked: this.soloLocked,
    };
  }

  public setElevationMismatch(mismatch: boolean): void {
    if (this.elevationMismatch !== mismatch) {
      this.elevationMismatch = mismatch;
      this.emitChange();
    }
  }

  public attachGame(
    pack: GameActivityPack,
    fallbackOverrides?: { activityId?: string; slots?: Record<string, string> }
  ): ArbitratorSnapshot {
    const now = this.nowFn();
    const isNewGame = this.activePack?.gameId !== pack.gameId;
    this.activePack = pack;

    if (isNewGame) {
      this.clearTimers();
      this.detectorStates.clear();
      this.tierDCandidateKey = null;
      this.pendingSuggestion = null;
      this.manualLocked = false;
      this.manualOverrides = null;
      this.yieldingToNative = pack.nativeRpcPolicy.hasNativeRpc && pack.nativeRpcPolicy.defaultYieldToNative;
      this.sessionStartedAtMs = now;
      this.activityStartedAtMs = now;
    }

    const fallbackActivity =
      pack.activities.find((a) => a.id === fallbackOverrides?.activityId) ?? pack.activities[0]!;
    const fallbackState: DetectedGameState = {
      gameId: pack.gameId,
      cluster: 'E_MANUAL_FLOW',
      priority: 'SESSION_FLOW_FALLBACK',
      activityId: fallbackActivity.id,
      slots: fallbackOverrides?.slots ?? {},
      confidence: 0.5,
      detectedAt: now,
      sourceLabel: 'Session Flow',
    };

    this.detectorStates.set('SESSION_FLOW_FALLBACK', fallbackState);
    if (this.yieldingToNative) {
      this.activePriority = 'NATIVE_YIELD';
      this.currentState = fallbackState;
      void this.onClearIpc?.();
      this.emitChange();
      return this.getSnapshot();
    }

    this.recomputeAndCommit();
    return this.getSnapshot();
  }

  public detachGame(): ArbitratorSnapshot {
    this.clearTimers();
    this.activePack = null;
    this.detectorStates.clear();
    this.tierDCandidateKey = null;
    this.pendingSuggestion = null;
    this.currentState = null;
    this.committedPayload = null;
    this.sessionStartedAtMs = null;
    this.activityStartedAtMs = null;
    this.activePriority = 'SESSION_FLOW_FALLBACK';
    this.manualLocked = false;
    this.manualOverrides = null;
    this.yieldingToNative = false;
    void this.onClearIpc?.();
    this.emitChange();
    return this.getSnapshot();
  }

  public setManualLock(locked: boolean): ArbitratorSnapshot {
    this.manualLocked = locked;
    if (!locked) {
      this.pendingSuggestion = null;
      if (!this.yieldingToNative) this.recomputeAndCommit();
    } else {
      this.activePriority = 'MANUAL_LOCK';
      this.emitChange();
    }
    return this.getSnapshot();
  }

  public setManualActivity(
    activityId: string,
    slots: Record<string, string>,
    lock = true,
    overrides?: ManualActivityOverrides
  ): ArbitratorSnapshot {
    if (!this.activePack) return this.getSnapshot();
    this.manualLocked = lock;
    this.yieldingToNative = false;
    this.manualOverrides = overrides ? { ...overrides } : null;
    if (overrides?.resetActivityTimer) {
      this.activityStartedAtMs = this.nowFn();
    }
    const state: DetectedGameState = {
      gameId: this.activePack.gameId,
      cluster: 'E_MANUAL_FLOW',
      priority: lock ? 'MANUAL_LOCK' : 'SESSION_FLOW_FALLBACK',
      activityId,
      slots,
      confidence: 1,
      detectedAt: this.nowFn(),
      sourceLabel: 'Manual Selection',
    };
    this.commitState(state, lock ? 'MANUAL_LOCK' : 'SESSION_FLOW_FALLBACK');
    return this.getSnapshot();
  }

  public setYieldToNative(yieldNative: boolean): ArbitratorSnapshot {
    this.yieldingToNative = yieldNative;
    if (yieldNative) {
      this.activePriority = 'NATIVE_YIELD';
      this.queuedIpcPayload = null;
      this.pendingCoalesceUntil = null;
      if (this.coalesceTimer) {
        clearTimeout(this.coalesceTimer);
        this.coalesceTimer = null;
      }
      void this.onClearIpc?.();
      this.emitChange();
    } else if (!this.manualLocked) {
      this.recomputeAndCommit();
    }
    return this.getSnapshot();
  }

  public submitDetection(state: DetectedGameState): ArbitratorSnapshot {
    if (!this.activePack || state.gameId !== this.activePack.gameId) {
      return this.getSnapshot();
    }

    if (state.priority === 'DETECTOR_TIER_D') {
      const key = `${state.gameId}:${state.activityId}:${stableSlotsKey(state.slots)}`;
      if (this.tierDCandidateKey !== key) {
        this.tierDCandidateKey = key;
        return this.getSnapshot();
      }
    }

    if (state.priority === 'DETECTOR_TIER_B' && this.tierBBurstMs > 0) {
      this.tierBPending = state;
      if (this.tierBBurstTimer) clearTimeout(this.tierBBurstTimer);
      this.tierBBurstTimer = setTimeout(() => {
        this.tierBBurstTimer = null;
        if (this.tierBPending) {
          const merged = this.tierBPending;
          this.tierBPending = null;
          this.acceptConfirmedDetection(merged);
        }
      }, this.tierBBurstMs);
      this.tierBBurstTimer.unref();
      return this.getSnapshot();
    }

    this.acceptConfirmedDetection(state);
    return this.getSnapshot();
  }

  public applyPendingSuggestion(): ArbitratorSnapshot {
    if (!this.pendingSuggestion || !this.activePack) return this.getSnapshot();
    const next = this.pendingSuggestion;
    this.pendingSuggestion = null;
    this.detectorStates.set(next.priority, next);
    this.commitState(next, this.manualLocked ? 'MANUAL_LOCK' : next.priority);
    return this.getSnapshot();
  }

  public handleFocusChange(isFocused: boolean): ArbitratorSnapshot {
    if (!this.activePack || !this.currentState) return this.getSnapshot();
    if (isFocused) {
      this.graceExpiresAt = null;
      if (this.graceTimer) {
        clearTimeout(this.graceTimer);
        this.graceTimer = null;
      }
      this.emitChange();
      return this.getSnapshot();
    }

    if (this.graceTimer) return this.getSnapshot();
    this.graceExpiresAt = this.nowFn() + this.graceWindowMs;
    this.graceTimer = setTimeout(() => {
      this.graceTimer = null;
      this.graceExpiresAt = null;
      this.detectorStates.delete('DETECTOR_TIER_A');
      this.detectorStates.delete('DETECTOR_TIER_B');
      this.detectorStates.delete('DETECTOR_TIER_C');
      this.detectorStates.delete('DETECTOR_TIER_D');
      if (!this.manualLocked && !this.yieldingToNative) {
        this.recomputeAndCommit();
      } else {
        this.emitChange();
      }
    }, this.graceWindowMs);
    this.graceTimer.unref();
    this.emitChange();
    return this.getSnapshot();
  }

  public dispose(): void {
    this.clearTimers();
  }

  private acceptConfirmedDetection(state: DetectedGameState): void {
    this.detectorStates.set(state.priority, state);
    if (this.manualLocked) {
      this.pendingSuggestion = state;
      this.emitChange();
      return;
    }
    if (this.yieldingToNative) {
      this.emitChange();
      return;
    }
    this.recomputeAndCommit();
  }

  private recomputeAndCommit(): void {
    if (!this.activePack) return;
    let best: DetectedGameState | null = null;
    for (const candidate of this.detectorStates.values()) {
      if (!best || PRIORITY_RANK[candidate.priority] < PRIORITY_RANK[best.priority]) {
        best = candidate;
      }
    }
    if (!best) return;
    this.commitState(best, best.priority);
  }

  private commitState(state: DetectedGameState, priority: PriorityLevel): void {
    if (!this.activePack) return;
    const now = this.nowFn();
    const activityChanged = this.currentState?.activityId !== state.activityId;
    if (activityChanged || !this.activityStartedAtMs) {
      this.activityStartedAtMs = now;
    }

    this.currentState = state;
    this.activePriority = priority;

    const activityDef = this.activePack.activities.find((a) => a.id === state.activityId);
    const activeManual = state.sourceLabel === 'Manual Selection' ? this.manualOverrides : null;
    const effectiveTimerMode = activeManual?.timerMode ?? activityDef?.timestampPolicy;
    const tsSec =
      effectiveTimerMode === 'session'
        ? Math.floor((this.sessionStartedAtMs ?? now) / 1000)
        : Math.floor((this.activityStartedAtMs ?? now) / 1000);

    const composed = composeActivity({
      pack: this.activePack,
      activityId: state.activityId,
      slotOverrides: state.slots,
      partyCurrent: activeManual?.partySize?.[0],
      startTimestamp: state.inGameTimestampStart ?? tsSec,
      endTimestamp: state.inGameTimestampEnd,
      countdownSeconds: activeManual?.countdownSeconds,
      nowMs: now,
    });

    const payload: SanitizedActivityPayload = { ...composed.payload };
    if (activeManual) {
      this.applyManualOverrides(payload, activeManual, composed.soloLocked, tsSec, now);
    }

    this.committedPayload = payload;
    this.soloLocked = composed.soloLocked;
    this.scheduleCoalescedIpc(payload);
    this.emitChange();
  }

  private applyManualOverrides(
    payload: SanitizedActivityPayload,
    ov: ManualActivityOverrides,
    soloLocked: boolean,
    tsSec: number,
    nowMs: number
  ): void {
    if (ov.statusDisplayType !== undefined) {
      payload.status_display_type = ov.statusDisplayType;
    }
    if (ov.detailsUrl !== undefined) {
      const u = ov.detailsUrl.trim();
      if (u && isStrictHttpsUrl(u) && payload.details) payload.details_url = u;
      else delete payload.details_url;
    }
    if (ov.stateUrl !== undefined) {
      const u = ov.stateUrl.trim();
      if (u && isStrictHttpsUrl(u) && payload.state) payload.state_url = u;
      else delete payload.state_url;
    }
    if (ov.largeImageOverride?.trim() && isValidAssetRef(ov.largeImageOverride)) {
      payload.assets = { ...(payload.assets ?? {}), large_image: ov.largeImageOverride.trim() };
    }
    if (ov.smallImageOverride?.trim() && isValidAssetRef(ov.smallImageOverride)) {
      payload.assets = { ...(payload.assets ?? {}), small_image: ov.smallImageOverride.trim() };
    }
    if (ov.largeUrl?.trim() && isStrictHttpsUrl(ov.largeUrl.trim()) && payload.assets?.large_image) {
      payload.assets = { ...payload.assets, large_url: ov.largeUrl.trim() };
    }
    if (ov.smallUrl?.trim() && isStrictHttpsUrl(ov.smallUrl.trim()) && payload.assets?.small_image) {
      payload.assets = { ...payload.assets, small_url: ov.smallUrl.trim() };
    }
    if (ov.partySize && !soloLocked) {
      const max = Math.max(1, Math.min(64, Math.floor(ov.partySize[1])));
      const cur = Math.max(1, Math.min(max, Math.floor(ov.partySize[0])));
      payload.party = { id: payload.party?.id ?? `${this.activePack?.gameId ?? 'gpe'}-party`, size: [cur, max] };
    }
    if (ov.buttons && ov.buttons.length > 0) {
      const cleanButtons = ov.buttons
        .filter((b) => b.label.trim().length > 0 && isStrictHttpsUrl(b.url.trim()))
        .slice(0, 2)
        .map((b) => ({
          label: (clampDiscordString(b.label) ?? b.label.trim()).slice(0, 32),
          url: b.url.trim(),
        }));
      if (cleanButtons.length > 0) payload.buttons = cleanButtons;
    }
    if (ov.timerMode === 'countdown') {
      const secs = Math.max(60, Math.floor(ov.countdownSeconds ?? 1800));
      payload.timestamps = { end: Math.floor(nowMs / 1000) + secs };
    } else if (ov.timerMode === 'session' || ov.timerMode === 'activity') {
      payload.timestamps = { start: tsSec };
    }
  }

  private scheduleCoalescedIpc(payload: SanitizedActivityPayload): void {
    const now = this.nowFn();
    const elapsed = this.lastPublishedAt === null ? this.coalesceMs : now - this.lastPublishedAt;

    if (elapsed >= this.coalesceMs) {
      this.queuedIpcPayload = null;
      this.pendingCoalesceUntil = null;
      this.lastPublishedAt = now;
      void this.onPublishIpc?.(payload, this.getSnapshot());
      return;
    }

    const remaining = this.coalesceMs - elapsed;
    this.queuedIpcPayload = payload;
    this.pendingCoalesceUntil = now + remaining;
    if (this.coalesceTimer) return;

    this.coalesceTimer = setTimeout(() => {
      this.coalesceTimer = null;
      const toSend = this.queuedIpcPayload;
      this.queuedIpcPayload = null;
      this.pendingCoalesceUntil = null;
      if (toSend && !this.yieldingToNative) {
        this.lastPublishedAt = this.nowFn();
        this.emitChange();
        void this.onPublishIpc?.(toSend, this.getSnapshot());
      }
    }, remaining);
    this.coalesceTimer.unref();
  }

  private clearTimers(): void {
    if (this.tierBBurstTimer) clearTimeout(this.tierBBurstTimer);
    if (this.graceTimer) clearTimeout(this.graceTimer);
    if (this.coalesceTimer) clearTimeout(this.coalesceTimer);
    this.tierBBurstTimer = null;
    this.graceTimer = null;
    this.coalesceTimer = null;
  }

  private emitChange(): void {
    this.onChange?.(this.getSnapshot());
  }
}
