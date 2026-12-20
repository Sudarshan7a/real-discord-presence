import { z } from 'zod';

export const FocusSignalKindSchema = z.enum(['clutch', 'hard_boss', 'none']);
export type FocusSignalKind = z.infer<typeof FocusSignalKindSchema>;

export const FocusSignalSchema = z.object({
  source: z.enum(['C1', 'C4', 'manual']),
  packId: z.string().min(1),
  kind: FocusSignalKindSchema,
  allyAlive: z.number().int().min(0).max(10).optional(),
  enemyAlive: z.number().int().min(0).max(10).optional(),
  bossBarPresent: z.boolean().optional(),
  bossName: z.string().max(64).optional(),
  focused: z.boolean().default(true),
  tsMs: z.number().nonnegative(),
});
export type FocusSignal = z.infer<typeof FocusSignalSchema>;

export const FocusModeConfigSchema = z.object({
  enabled: z.boolean().default(false),
  discordDuckFactor: z.number().min(0).max(1).default(0.2),
  spotifyDuckFactor: z.number().min(0).max(1).default(0.1),
  duckRampMs: z.number().int().min(50).max(2000).default(250),
  restoreRampMs: z.number().int().min(50).max(3000).default(800),
  clutchHoldMs: z.number().int().min(0).max(10_000).default(2000),
  bossReleaseMs: z.number().int().min(1000).max(15_000).default(5000),
  vipDuckFactor: z.number().min(0).max(1).default(0.75),
  nonVipDuckFactor: z.number().min(0).max(1).default(0.15),
  hardBossMatchers: z
    .array(z.string().min(1).max(64))
    .default([
      'The Knave',
      'Azhdaha',
      'Spiral Abyss',
      'Stygian Onslaught',
      'All-Devouring Narwhal',
      'Raiden Shogun',
    ]),
});
export type FocusModeConfig = z.infer<typeof FocusModeConfigSchema>;

export const VoiceRoleSchema = z.enum(['default', 'igl', 'duo', 'vip']);
export type VoiceRole = z.infer<typeof VoiceRoleSchema>;

export const VoiceParticipantSchema = z.object({
  userId: z.string().min(1).max(32),
  displayName: z.string().min(1).max(64),
  /** Normalized stereo position in [-1.0 (left), +1.0 (right)]. */
  position: z.number().min(-1).max(1).default(0),
  role: VoiceRoleSchema.default('default'),
  baseVolume: z.number().min(0).max(2).default(1),
});
export type VoiceParticipant = z.infer<typeof VoiceParticipantSchema>;

export const SpatialVoiceConfigSchema = z.object({
  enabled: z.boolean().default(false),
  maxSpread: z.number().min(0).max(1).default(0.65),
  rpcClientId: z.string().regex(/^\d{17,20}$/).optional(),
  rpcAccessToken: z.string().min(1).max(256).optional(),
});
export type SpatialVoiceConfig = z.infer<typeof SpatialVoiceConfigSchema>;

export const StereoPanSchema = z.object({
  left: z.number().min(0).max(1),
  right: z.number().min(0).max(1),
});
export type StereoPan = z.infer<typeof StereoPanSchema>;

export interface VoiceApplyCommand {
  userId: string;
  pan: StereoPan;
  volume: number;
}

export interface SmtcNowPlaying {
  title: string;
  artist: string;
  positionMs: number;
  durationMs: number;
  playbackStatus: string;
}

export type AudioTier = 'tier1_bridge' | 'tier2_rpc' | 'tier3_wasapi' | 'idle';

export interface FocusModeState {
  active: boolean;
  kind: FocusSignalKind;
  reason: string | null;
  packId: string | null;
  engagedAtMs: number | null;
  holdUntilMs: number | null;
}

export interface AudioAutomationSnapshot {
  focus: FocusModeState;
  focusConfig: FocusModeConfig;
  spatialConfig: SpatialVoiceConfig;
  participants: VoiceParticipant[];
  activeTier: AudioTier;
  wasapiRunning: boolean;
  bridgeVoiceCapable: boolean;
  rpcConnected: boolean;
  lastError: string | null;
}
