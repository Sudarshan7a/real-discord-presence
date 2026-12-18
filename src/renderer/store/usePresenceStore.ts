import { create } from 'zustand';
import type { GameActivityPack } from '@shared/pack-schema';
import type { ArbitratorSnapshot, SavedGame, SessionSnapshot } from '@shared/types';
import { toastManager } from '@/components/ui/toast';
import {
  type ActiveFlowView,
  type ActivePresenceView,
  type ArbitratorViewState,
  buildOfferId,
  type IpcStatusState,
  mapCluster,
  type PendingDetectionOffer,
} from '@/store/presenceTypes';

export type {
  ActiveFlowView,
  ActivePresenceView,
  ArbitratorViewState,
  ClusterBadge,
  IpcStatusState,
  PendingDetectionOffer,
} from '@/store/presenceTypes';

interface PresenceStoreState {
  hydrated: boolean;
  ipcStatus: IpcStatusState;
  arbitrator: ArbitratorViewState;
  activePresence: ActivePresenceView;
  pendingOffer: PendingDetectionOffer | null;
  dismissedOfferId: string | null;
  activeFlow: ActiveFlowView;
  games: SavedGame[];
  packs: GameActivityPack[];
  packsVersion: number;

  applySessionSnapshot: (snap: SessionSnapshot) => void;
  applyArbitratorSnapshot: (snap: ArbitratorSnapshot) => void;
  setGames: (games: SavedGame[]) => void;
  setPacks: (packs: GameActivityPack[], bumpVersion?: boolean) => void;
  markHydrated: () => void;
  dismissOffer: (offerId: string) => void;
  toggleManualLock: () => Promise<void>;
  toggleYieldToNative: () => Promise<void>;
  acceptOffer: (offerId?: string) => Promise<void>;
  clearPresence: () => Promise<void>;
  forcePushSync: () => Promise<void>;
}

export const usePresenceStore = create<PresenceStoreState>((set, get) => ({
  hydrated: false,
  ipcStatus: {
    connected: false,
    status: 'idle',
    pipeIndex: null,
    coalescingUntilMs: null,
    lastAckMs: null,
    discordUser: null,
    lastError: null,
  },
  arbitrator: {
    winningLayer: 'SESSION_FLOW_FALLBACK',
    manualLock: false,
    yieldToNative: false,
    graceTtlEndsAtMs: null,
    adminElevationMismatch: false,
    soloLocked: false,
  },
  activePresence: {
    gameId: null,
    gameTitle: null,
    cluster: null,
    confidence: 0,
    details: '',
    state: '',
    activityType: 0,
    statusDisplayType: 0,
    soloLocked: false,
    sessionStartedAtMs: null,
    activityStartedAtMs: null,
    endTimestamp: null,
    timerMode: 'elapsed',
  },
  pendingOffer: null,
  dismissedOfferId: null,
  activeFlow: {
    flowId: null,
    stepIndex: 0,
    totalSteps: 0,
    nextTransitionAtMs: null,
    paused: false,
  },
  games: [],
  packs: [],
  packsVersion: 0,

  applySessionSnapshot: (snap) =>
    set((prev) => {
      const isIdleClear = snap.status === 'idle' && !snap.activeGameId;
      return {
        ipcStatus: {
          connected: snap.status === 'active' || snap.status === 'paused',
          status: snap.status,
          pipeIndex: snap.pipeIndex >= 0 ? snap.pipeIndex : null,
          coalescingUntilMs: isIdleClear ? null : (snap.rateLimitUntil ?? prev.ipcStatus.coalescingUntilMs),
          lastAckMs: snap.lastAckMs,
          discordUser: snap.discordUser ?? null,
          lastError: snap.errorMessage ?? null,
        },
        activePresence: {
          ...prev.activePresence,
          gameId: isIdleClear ? null : (snap.activeGameId ?? prev.activePresence.gameId),
          gameTitle: isIdleClear ? null : (snap.activeGameName ?? prev.activePresence.gameTitle),
          details: snap.details,
          state: snap.state,
          activityType: snap.activityType,
          statusDisplayType: snap.statusDisplayType,
          detailsUrl: snap.detailsUrl,
          stateUrl: snap.stateUrl,
          largeImageUrl: snap.largeUrl,
          smallImageUrl: snap.smallImage ?? undefined,
          partySize: snap.partySize?.[0],
          partyMax: snap.partySize?.[1],
          sessionStartedAtMs: isIdleClear ? null : (snap.startTimestamp ?? prev.activePresence.sessionStartedAtMs),
          endTimestamp: snap.endTimestamp,
          timerMode: snap.timerMode,
        },
        activeFlow: {
          ...prev.activeFlow,
          stepIndex: snap.stepIndex ?? 0,
          totalSteps: snap.totalSteps ?? 0,
          paused: snap.status === 'paused',
        },
      };
    }),

  applyArbitratorSnapshot: (snap) =>
    set((prev) => {
      const offerId = buildOfferId(snap);
      const pending = snap.pendingSuggestion;
      const pack = pending ? prev.packs.find((p) => p.gameId === pending.gameId) : undefined;
      const act = pack?.activities.find((a) => a.id === pending?.activityId);
      const badge = mapCluster(pending?.cluster);
      const nextOffer: PendingDetectionOffer | null =
        pending && offerId && offerId !== prev.dismissedOfferId && badge && badge !== 'manual'
          ? {
              id: offerId,
              gameId: pending.gameId,
              gameTitle: pack?.title ?? pending.gameId,
              activityLabel: act?.label ?? pending.activityId,
              cluster: badge,
              detectedAtMs: pending.detectedAt,
            }
          : null;

      const cur = snap.currentState;
      const activePack = snap.activeGameId ? prev.packs.find((p) => p.gameId === snap.activeGameId) : undefined;
      const committed = snap.committedPayload;
      return {
        ipcStatus: {
          ...prev.ipcStatus,
          coalescingUntilMs: snap.pendingCoalesceUntil ?? prev.ipcStatus.coalescingUntilMs,
        },
        arbitrator: {
          winningLayer: snap.activePriority,
          manualLock: snap.manualLocked,
          yieldToNative: snap.yieldingToNative,
          graceTtlEndsAtMs: snap.graceExpiresAt,
          adminElevationMismatch: snap.elevationMismatch,
          soloLocked: snap.soloLocked,
        },
        activePresence: {
          ...prev.activePresence,
          gameId: snap.activeGameId ?? prev.activePresence.gameId,
          gameTitle: activePack?.title ?? prev.activePresence.gameTitle,
          cluster: mapCluster(cur?.cluster),
          confidence: cur?.confidence ?? 0,
          details: committed?.details ?? prev.activePresence.details,
          state: committed?.state ?? prev.activePresence.state,
          statusDisplayType: committed?.status_display_type ?? prev.activePresence.statusDisplayType,
          detailsUrl: committed?.details_url ?? prev.activePresence.detailsUrl,
          stateUrl: committed?.state_url ?? prev.activePresence.stateUrl,
          largeImageUrl: committed?.assets?.large_image ?? prev.activePresence.largeImageUrl,
          smallImageUrl: committed?.assets?.small_image ?? prev.activePresence.smallImageUrl,
          partySize: committed?.party?.size[0] ?? prev.activePresence.partySize,
          partyMax: committed?.party?.size[1] ?? prev.activePresence.partyMax,
          soloLocked: snap.soloLocked,
          sessionStartedAtMs: snap.sessionStartedAtMs ?? prev.activePresence.sessionStartedAtMs,
          activityStartedAtMs: snap.activityStartedAtMs ?? prev.activePresence.activityStartedAtMs,
        },
        pendingOffer: nextOffer,
      };
    }),

  setGames: (games) => set({ games }),
  setPacks: (packs, bumpVersion = false) =>
    set((prev) => ({ packs, packsVersion: bumpVersion ? prev.packsVersion + 1 : prev.packsVersion })),
  markHydrated: () => set({ hydrated: true }),

  dismissOffer: (offerId) => set({ dismissedOfferId: offerId, pendingOffer: null }),

  toggleManualLock: async () => {
    const api = window.presenceApi;
    if (!api) return;
    try {
      const next = await api.setManualLock(!get().arbitrator.manualLock);
      get().applyArbitratorSnapshot(next);
    } catch (err) {
      toastManager.add({ id: 'ipc-action-error', type: 'error', title: 'Manual Lock Failed', description: String(err) });
    }
  },

  toggleYieldToNative: async () => {
    const api = window.presenceApi;
    if (!api) return;
    try {
      const next = await api.setYieldToNative(!get().arbitrator.yieldToNative);
      get().applyArbitratorSnapshot(next);
    } catch (err) {
      toastManager.add({ id: 'ipc-action-error', type: 'error', title: 'Yield Toggle Failed', description: String(err) });
    }
  },

  acceptOffer: async (offerId) => {
    const api = window.presenceApi;
    if (!api) return;
    try {
      const next = await api.applyArbitratorSuggestion();
      set({ dismissedOfferId: offerId ?? null, pendingOffer: null });
      get().applyArbitratorSnapshot(next);
    } catch (err) {
      toastManager.add({ id: 'ipc-action-error', type: 'error', title: 'Apply Offer Failed', description: String(err) });
    }
  },

  clearPresence: async () => {
    const api = window.presenceApi;
    if (!api) return;
    try {
      const snap = await api.turnOff();
      get().applySessionSnapshot(snap);
    } catch (err) {
      toastManager.add({ id: 'ipc-action-error', type: 'error', title: 'Clear Presence Failed', description: String(err) });
    }
  },

  forcePushSync: async () => {
    const api = window.presenceApi;
    if (!api) return;
    const p = get().activePresence;
    try {
      const snap = p.gameId
        ? await api.updateActivity({
            details: p.details || 'In Game',
            state: p.state || 'Playing',
            activityType: p.activityType,
            statusDisplayType: p.statusDisplayType,
            detailsUrl: p.detailsUrl,
            stateUrl: p.stateUrl,
          })
        : await api.resumePresence();
      get().applySessionSnapshot(snap);
    } catch (err) {
      toastManager.add({ id: 'ipc-action-error', type: 'error', title: 'Force Sync Failed', description: String(err) });
    }
  },
}));
