import type { DetectionCluster, PriorityLevel } from '@shared/pack-schema';
import type { ArbitratorSnapshot, SessionSnapshot } from '@shared/types';

export type ClusterBadge = 'A' | 'B' | 'C' | 'D' | 'manual';

export interface IpcStatusState {
  connected: boolean;
  status: SessionSnapshot['status'];
  pipeIndex: number | null;
  coalescingUntilMs: number | null;
  lastAckMs: number | null;
  discordUser: string | null;
  lastError: string | null;
}

export interface ArbitratorViewState {
  winningLayer: PriorityLevel;
  manualLock: boolean;
  yieldToNative: boolean;
  graceTtlEndsAtMs: number | null;
  adminElevationMismatch: boolean;
  soloLocked: boolean;
}

export interface ActivePresenceView {
  gameId: string | null;
  gameTitle: string | null;
  cluster: ClusterBadge | null;
  confidence: number;
  details: string;
  state: string;
  activityType: 0 | 2 | 3 | 5;
  statusDisplayType: 0 | 1 | 2;
  detailsUrl?: string;
  stateUrl?: string;
  largeImageUrl?: string;
  smallImageUrl?: string;
  partySize?: number;
  partyMax?: number;
  soloLocked: boolean;
  sessionStartedAtMs: number | null;
  activityStartedAtMs: number | null;
  endTimestamp: number | null;
  timerMode: SessionSnapshot['timerMode'];
}

export interface PendingDetectionOffer {
  id: string;
  gameId: string;
  gameTitle: string;
  activityLabel: string;
  cluster: 'A' | 'B' | 'C' | 'D';
  detectedAtMs: number;
}

export interface ActiveFlowView {
  flowId: string | null;
  stepIndex: number;
  totalSteps: number;
  nextTransitionAtMs: number | null;
  paused: boolean;
}

export function mapCluster(cluster: DetectionCluster | undefined): ClusterBadge | null {
  if (!cluster) return null;
  if (cluster === 'A_LOCAL_API') return 'A';
  if (cluster === 'B_LOG_TAIL') return 'B';
  if (cluster === 'C_WINDOW_MOD') return 'C';
  if (cluster === 'D_PASSIVE_OCR') return 'D';
  return 'manual';
}

export function buildOfferId(snap: ArbitratorSnapshot): string | null {
  const s = snap.pendingSuggestion;
  if (!s) return null;
  return `${s.gameId}:${s.activityId}:${s.detectedAt}`;
}
