import { describe, expect, it } from 'vitest';
import { FocusModeConfigSchema } from '../../src/v4/audio/schemas';
import {
  buildDuckTargetsMap,
  buildRestoreVoiceBatch,
  computeStereoPan,
  planVoiceBatch,
} from '../../src/v4/audio/voice-stage-planner';

describe('VoiceStagePlanner', () => {
  it('applies anti-fatigue equal-power stereo curve with 35% default cross-ear bleed', () => {
    expect(computeStereoPan(0)).toEqual({ left: 1, right: 1 });
    expect(computeStereoPan(-1, 0.65)).toEqual({ left: 1, right: 0.35 });
    expect(computeStereoPan(1, 0.65)).toEqual({ left: 0.35, right: 1 });
    expect(computeStereoPan(-0.5, 0.65)).toEqual({ left: 1, right: 0.675 });
  });

  it('keeps IGL/Duo VIP voices at 75% and ducks non-VIP teammates to 15% during clutch', () => {
    const participants = [
      { userId: '1', displayName: 'IGL', position: 0.4, role: 'igl' as const, baseVolume: 1 },
      { userId: '2', displayName: 'Duo', position: 0, role: 'duo' as const, baseVolume: 1 },
      { userId: '3', displayName: 'Teammate', position: 0.8, role: 'default' as const, baseVolume: 1 },
    ];

    const batch = planVoiceBatch({
      participants,
      maxSpread: 0.65,
      clutchActive: true,
      vipDuckFactor: 0.75,
      nonVipDuckFactor: 0.15,
    });

    // IGL snaps to center at 75%
    expect(batch[0]).toEqual({ userId: '1', pan: { left: 1, right: 1 }, volume: 0.75 });
    // Duo pans soft left at 75%
    expect(batch[1]?.volume).toBe(0.75);
    expect(batch[1]?.pan.left).toBe(1);
    expect(batch[1]?.pan.right).toBeLessThan(1);
    // Non-VIP teammate ducks to 15% while keeping right position
    expect(batch[2]?.volume).toBe(0.15);
    expect(batch[2]?.pan.right).toBe(1);
    expect(batch[2]?.pan.left).toBeCloseTo(0.48, 3);

    const restored = buildRestoreVoiceBatch(participants);
    expect(restored.every((c) => c.pan.left === 1 && c.pan.right === 1 && c.volume === 1)).toBe(true);
  });

  it('builds duck targets with Spotify always included and Discord gated by tier fallback', () => {
    const cfg = FocusModeConfigSchema.parse({});
    expect(buildDuckTargetsMap(cfg, false)).toEqual({ 'spotify.exe': 0.1 });
    expect(buildDuckTargetsMap(cfg, true)).toEqual({ 'spotify.exe': 0.1, 'discord.exe': 0.2 });
  });
});
