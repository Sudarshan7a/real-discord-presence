import type {
  FocusModeConfig,
  StereoPan,
  VoiceApplyCommand,
  VoiceParticipant,
} from './schemas';

/**
 * Anti-fatigue equal-power stereo panning curve.
 * With default `maxSpread = 0.65`, hard left preserves 35% cross-ear bleed
 * (`{ left: 1.0, right: 0.35 }`) to avoid ear fatigue during long sessions.
 */
export function computeStereoPan(position: number, maxSpread = 0.65): StereoPan {
  const pos = Math.max(-1, Math.min(1, Number.isFinite(position) ? position : 0));
  const spread = Math.max(0, Math.min(1, Number.isFinite(maxSpread) ? maxSpread : 0.65));
  if (pos < 0) {
    return {
      left: 1,
      right: Number((1 - Math.abs(pos) * spread).toFixed(4)),
    };
  }
  if (pos > 0) {
    return {
      left: Number((1 - Math.abs(pos) * spread).toFixed(4)),
      right: 1,
    };
  }
  return { left: 1, right: 1 };
}

function isVipRole(role: VoiceParticipant['role']): boolean {
  return role === 'igl' || role === 'duo' || role === 'vip';
}

export interface PlanVoiceBatchOptions {
  participants: readonly VoiceParticipant[];
  maxSpread?: number;
  clutchActive: boolean;
  vipDuckFactor?: number;
  nonVipDuckFactor?: number;
}

/**
 * Computes per-participant stereo pan + VIP pass-through volume commands.
 * During clutch mode, non-VIP teammates duck to `nonVipDuckFactor` (default 15%)
 * while pinned IGL/Duo/VIP voices stay audible at `vipDuckFactor` (default 75%).
 */
export function planVoiceBatch(opts: PlanVoiceBatchOptions): VoiceApplyCommand[] {
  const maxSpread = opts.maxSpread ?? 0.65;
  const vipScale = opts.vipDuckFactor ?? 0.75;
  const nonVipScale = opts.nonVipDuckFactor ?? 0.15;

  return opts.participants.map((p) => {
    const position =
      p.role === 'igl' && opts.clutchActive ? 0 : p.role === 'duo' && p.position === 0 ? -0.35 : p.position;
    const scale = opts.clutchActive ? (isVipRole(p.role) ? vipScale : nonVipScale) : 1;
    const volume = Number(Math.max(0, Math.min(2, p.baseVolume * scale)).toFixed(4));
    return {
      userId: p.userId,
      pan: computeStereoPan(position, maxSpread),
      volume,
    };
  });
}

export function buildRestoreVoiceBatch(participants: readonly VoiceParticipant[]): VoiceApplyCommand[] {
  return participants.map((p) => ({
    userId: p.userId,
    pan: { left: 1, right: 1 },
    volume: p.baseVolume,
  }));
}

export function buildDuckTargetsMap(config: FocusModeConfig, includeDiscord: boolean): Record<string, number> {
  const targets: Record<string, number> = {
    'spotify.exe': config.spotifyDuckFactor,
  };
  if (includeDiscord) {
    targets['discord.exe'] = config.discordDuckFactor;
  }
  return targets;
}
