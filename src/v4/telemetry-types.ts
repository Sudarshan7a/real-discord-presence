import type { ChannelId } from '../shared/dossier-schema';

export const CHANNEL_AUTHORITY_WEIGHTS: Record<ChannelId, number> = {
  C1: 1.0,
  C5: 0.92,
  C2: 0.85,
  C3: 0.8,
  C4: 0.75,
  C6: 0.7,
};

export type PrestigePolicy = 'strict' | 'balanced' | 'off';

export interface TelemetrySignal {
  packId: string;
  channel: ChannelId;
  tsMs: number;
  ttlMs: number;
  fields: Record<string, unknown>;
  confidence?: number;
  source?: string;
}

export interface FusedFieldProvenance {
  value: unknown;
  channel: ChannelId;
  weight: number;
  tsMs: number;
  expiresAtMs: number;
}

export interface FusedGameState {
  packId: string;
  mode: string;
  fields: Record<string, unknown>;
  fieldProvenance: Record<string, FusedFieldProvenance>;
  activeChannels: ChannelId[];
  updatedAtMs: number;
}

export interface PrestigeVerdict {
  promoted: boolean;
  suppressed: boolean;
  gateId: string | null;
  label: string | null;
  reason: string;
  sanitizedFields: Record<string, unknown>;
}

export interface InspectorEventEntry {
  seq: number;
  tsMs: number;
  type: 'signal' | 'fusion' | 'prestige' | 'publish';
  packId: string;
  channel?: ChannelId;
  summary: string;
  verdict?: Pick<PrestigeVerdict, 'promoted' | 'suppressed' | 'gateId' | 'reason'>;
  fields?: Record<string, unknown>;
}

export interface VisionTickEvent {
  v: 2;
  event: 'vision_tick';
  packId: string;
  tsMs: number;
  frameWidth: number;
  frameHeight: number;
  anchors: Record<string, boolean>;
  ocr: Record<string, { text: string; confidence: number }>;
  emblems: Record<string, { label: string; dhashDist: number; hsvSim: number; score: number }>;
}

export interface ShmSampleEvent {
  v: 2;
  event: 'shm_sample';
  shmName: string;
  fields: Record<string, string>;
}
