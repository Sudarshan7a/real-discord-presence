import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { rankCompoundPaletteQueries } from '../../src/core/pack-palette-matcher';
import { PackRegistry } from '../../src/core/pack-registry';
import {
  advanceAutoStepValue,
  calculateJitteredDurationMs,
  SessionFlowEngine,
} from '../../src/core/session-flow-engine';

function loadAll61Packs() {
  const registry = new PackRegistry({
    curatedPacksDir: path.join(process.cwd(), 'packs/core'),
    expansionPacksDir: path.join(process.cwd(), 'packs/expansion'),
    archetypesDir: path.join(process.cwd(), 'packs/archetypes'),
  });
  for (const bundle of [
    'fps-shooters',
    'extraction-coop',
    'sandbox-social',
    'moba-strategy',
    'rpg-mmo-gacha',
    'crime-racing-sports',
  ]) {
    registry.loadCategoryBundle(bundle);
  }
  return registry.listAllPacks().map((r) => r.pack);
}

describe('Phase V3-09: Session Flow Engine & Command Palette v2', () => {
  it('keeps jittered duration strictly bounded within durationMinutesRange', () => {
    const range: [number, number] = [10, 20];
    const minMs = 10 * 60_000;
    const maxMs = 20 * 60_000;

    for (let i = 0; i < 40; i += 1) {
      const val = calculateJitteredDurationMs(range, {
        jitterEnabled: true,
        rng: () => (i % 10) / 10,
      });
      expect(val).toBeGreaterThanOrEqual(minMs);
      expect(val).toBeLessThanOrEqual(maxMs);
    }

    // Extreme low & high RNG edge cases clamp cleanly
    expect(calculateJitteredDurationMs([12, 16], { jitterEnabled: true, rng: () => 0 })).toBeGreaterThanOrEqual(
      12 * 60_000
    );
    expect(calculateJitteredDurationMs([12, 16], { jitterEnabled: true, rng: () => 0.9999 })).toBeLessThanOrEqual(
      16 * 60_000
    );
  });

  it('auto-steps act, floor, and fractional run counters cleanly', () => {
    expect(advanceAutoStepValue('Act 1')).toEqual({ next: 'Act 2', incremented: true, completedCycle: false });
    expect(advanceAutoStepValue('Floor 12-1')).toEqual({
      next: 'Floor 12-2',
      incremented: true,
      completedCycle: false,
    });
    expect(advanceAutoStepValue('Run 1/3')).toEqual({
      next: 'Run 2/3',
      incremented: true,
      completedCycle: false,
    });
    expect(advanceAutoStepValue('Run 2/3')).toEqual({
      next: 'Run 3/3',
      incremented: true,
      completedCycle: true,
    });
    expect(advanceAutoStepValue('Run 3/3')).toEqual({
      next: 'Run 1/3',
      incremented: true,
      completedCycle: true,
    });
    expect(advanceAutoStepValue('Boss 2 of 4')).toEqual({
      next: 'Boss 3 of 4',
      incremented: true,
      completedCycle: false,
    });
  });

  it('reorders and steps through SessionFlowEngine queue without leaking state', () => {
    const applied: string[] = [];
    const engine = new SessionFlowEngine({
      onStepApply: (step) => applied.push(`${step.activityId}:${JSON.stringify(step.slotOverrides)}`),
    });
    engine.loadFlow([
      { activityId: 'floor-push', slotOverrides: { floor: 'Floor 12-1' }, durationMinutesRange: [5, 10] },
      { activityId: 'boss-clear', slotOverrides: { boss: 'Run 1/3' }, durationMinutesRange: [10, 15] },
    ]);
    engine.reorderStep(0, 1);
    expect(engine.getSnapshot().steps[0]?.activityId).toBe('boss-clear');

    engine.jumpToStep(0);
    expect(applied[0]).toContain('boss-clear');
    engine.nextStep(true);
    expect(applied[1]).toContain('floor-push');

    const cb = vi.fn();
    engine.setOnStepApply(cb);
    engine.loadFlow([{ activityId: 'act-grind', slotOverrides: { act: 'Act 1' }, durationMinutesRange: [5, 8] }]);
    engine.nextStep(true);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(engine.getSnapshot().steps[0]?.slotOverrides.act).toBe('Act 2');
  });

  it('ranks compound palette queries (game + activity + modifier) with exact hits first', () => {
    const packs = loadAll61Packs();
    expect(packs.length).toBeGreaterThanOrEqual(61);

    const genshinHits = rankCompoundPaletteQueries('genshin stygian', packs);
    expect(genshinHits.length).toBeGreaterThan(0);
    expect(genshinHits[0]?.pack.gameId).toBe('genshin-impact');
    expect(genshinHits[0]?.activityId).toContain('stygian');

    const valHits = rankCompoundPaletteQueries('val lotus', packs);
    expect(valHits.length).toBeGreaterThan(0);
    expect(valHits[0]?.pack.gameId).toBe('valorant');
    expect(Object.values(valHits[0]?.slotOverrides ?? {})).toContain('Lotus');

    const marathonHits = rankCompoundPaletteQueries('marathon', packs);
    expect(marathonHits[0]?.pack.gameId).toBe('marathon');
  });
});
