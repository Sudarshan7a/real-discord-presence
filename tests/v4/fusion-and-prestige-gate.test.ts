import { describe, expect, it } from 'vitest';
import type { GameDossier } from '../../src/shared/dossier-schema';
import { FusionOrchestrator } from '../../src/v4/fusion-orchestrator';
import { PrestigeGate } from '../../src/v4/prestige-gate';
import { TelemetryBus } from '../../src/v4/telemetry-bus';

const VALORANT_DOSSIER: GameDossier = {
  schemaVersion: 4,
  packId: 'valorant',
  appId: '700136079562375258',
  title: 'VALORANT',
  category: 'flagship',
  processNames: ['VALORANT-Win64-Shipping.exe'],
  channels: ['C1', 'C4'],
  soloLocked: false,
  prestigeGates: [
    {
      id: 'ascendant-plus',
      minRankTier: 'Ascendant 1',
      requiredFlags: [],
      suppressBelowThreshold: true,
      label: 'Ascendant+',
    },
  ],
};

const GENSHIN_DOSSIER: GameDossier = {
  schemaVersion: 4,
  packId: 'genshin-impact',
  appId: '762434991303950386',
  title: 'Genshin Impact',
  category: 'flagship',
  processNames: ['GenshinImpact.exe'],
  channels: ['C4', 'C6'],
  soloLocked: true,
  prestigeGates: [
    {
      id: 'abyss-12',
      minNumericMetric: 12,
      requiredFlags: ['spiral_abyss'],
      suppressBelowThreshold: true,
      label: 'Floor 12',
    },
  ],
};

describe('Phase V4-02: TelemetryBus, PrestigeGate & FusionOrchestrator', () => {
  it('resolves C1 > C4 conflicts on overlapping fields while keeping non-overlapping C4 enrichment', () => {
    const bus = new TelemetryBus(250);
    const orch = new FusionOrchestrator(bus);
    const t0 = 1_000_000;

    bus.publish({
      packId: 'valorant',
      channel: 'C4',
      tsMs: t0,
      ttlMs: 10_000,
      fields: { map: 'Bind', lobbyAvgRank: 'Immortal 2', mode: 'Competitive' },
    });
    bus.publish({
      packId: 'valorant',
      channel: 'C1',
      tsMs: t0 + 100,
      ttlMs: 10_000,
      fields: { map: 'Ascent', score: '8-6', mode: 'Competitive' },
    });

    const out = orch.evaluate(VALORANT_DOSSIER, t0 + 200);
    expect(out.fused.fields['map']).toBe('Ascent');
    expect(out.fused.fieldProvenance['map']?.channel).toBe('C1');
    expect(out.fused.fields['lobbyAvgRank']).toBe('Immortal 2');
    expect(out.fused.fieldProvenance['lobbyAvgRank']?.channel).toBe('C4');
    expect(out.verdict.promoted).toBe(true);
    expect(out.verdict.suppressed).toBe(false);
  });

  it('expires stale C1 signals after ttlMs and falls back cleanly', () => {
    const bus = new TelemetryBus(250);
    const orch = new FusionOrchestrator(bus);
    const t0 = 2_000_000;

    bus.publish({
      packId: 'valorant',
      channel: 'C1',
      tsMs: t0,
      ttlMs: 2_000,
      fields: { map: 'Ascent', mode: 'Competitive' },
    });
    bus.publish({
      packId: 'valorant',
      channel: 'C4',
      tsMs: t0 + 1_000,
      ttlMs: 10_000,
      fields: { map: 'Haven', lobbyAvgRank: 'Radiant' },
    });

    // At t0 + 3500, C1 has expired while C4 remains active
    const out = orch.evaluate(VALORANT_DOSSIER, t0 + 3_500);
    expect(out.fused.fields['map']).toBe('Haven');
    expect(out.fused.activeChannels).toEqual(['C4']);
  });

  it('suppresses mid/low-elo ranks and routine gacha floors while logging verdicts to Inspector', () => {
    const bus = new TelemetryBus(250);
    const orch = new FusionOrchestrator(bus);
    const gate = new PrestigeGate();
    const t0 = 3_000_000;

    // Gold 2 in VALORANT -> suppressed
    bus.publish({
      packId: 'valorant',
      channel: 'C1',
      tsMs: t0,
      ttlMs: 10_000,
      fields: { mode: 'Competitive', map: 'Ascent', score: '8-6', rankTier: 'Gold 2' },
    });
    const valLow = orch.evaluate(VALORANT_DOSSIER, t0 + 50);
    expect(valLow.verdict.suppressed).toBe(true);
    expect(valLow.verdict.sanitizedFields['rankTier']).toBeUndefined();
    expect(valLow.verdict.sanitizedFields['map']).toBe('Ascent');

    // Genshin Floor 9 -> suppressed; Floor 12 -> promoted
    const floor9 = gate.evaluate(GENSHIN_DOSSIER, { spiral_abyss: true, floor: 9 });
    expect(floor9.suppressed).toBe(true);
    const floor12 = gate.evaluate(GENSHIN_DOSSIER, { spiral_abyss: true, floor: 12 });
    expect(floor12.promoted).toBe(true);
    expect(floor12.suppressed).toBe(false);

    const history = bus.getHistory();
    expect(history.some((e) => e.type === 'prestige' && e.verdict?.suppressed === true)).toBe(true);
  });

  it('enforces 3000ms dwell time and 4000ms publish throttle except mode changes', () => {
    const bus = new TelemetryBus(250);
    const orch = new FusionOrchestrator(bus, { dwellMs: 3000, publishThrottleMs: 4000 });
    const t0 = 4_000_000;

    bus.publish({ packId: 'valorant', channel: 'C1', tsMs: t0, ttlMs: 20_000, fields: { mode: 'Competitive' } });
    const first = orch.evaluate(VALORANT_DOSSIER, t0);
    expect(first.shouldPublish).toBe(true);

    // Same mode 1000ms later -> throttled
    const second = orch.evaluate(VALORANT_DOSSIER, t0 + 1000);
    expect(second.shouldPublish).toBe(false);

    // Sub-3s transient mode change -> held by dwell
    bus.publish({ packId: 'valorant', channel: 'C1', tsMs: t0 + 1500, ttlMs: 20_000, fields: { mode: 'Custom Game' } });
    const third = orch.evaluate(VALORANT_DOSSIER, t0 + 1500);
    expect(third.fused.mode).toBe('Competitive');

    // After 4500ms -> dwell satisfied & throttle elapsed
    const fourth = orch.evaluate(VALORANT_DOSSIER, t0 + 4600);
    expect(fourth.fused.mode).toBe('Custom Game');
    expect(fourth.shouldPublish).toBe(true);
  });
});
