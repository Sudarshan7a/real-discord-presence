import { describe, expect, it } from 'vitest';
import { FocusModeEngine } from '../../src/v4/audio/focus-mode-engine';

describe('FocusModeEngine', () => {
  it('engages clutch after 2 consecutive 1vN samples, holds 2000ms on release, and releases on focus loss', () => {
    const engine = new FocusModeEngine({ enabled: true, clutchHoldMs: 2000 });

    // Single sample must not engage yet
    const s1 = engine.ingest({
      source: 'C4',
      packId: 'valorant',
      kind: 'clutch',
      allyAlive: 1,
      enemyAlive: 3,
      focused: true,
      tsMs: 0,
    });
    expect(s1.action).toBe('none');
    expect(s1.state.active).toBe(false);

    // Second consecutive sample engages
    const s2 = engine.ingest({
      source: 'C4',
      packId: 'valorant',
      kind: 'clutch',
      allyAlive: 1,
      enemyAlive: 3,
      focused: true,
      tsMs: 500,
    });
    expect(s2.action).toBe('engage');
    expect(s2.state.active).toBe(true);
    expect(s2.state.reason).toContain('1v3');

    // End clutch -> enters 2000ms hold window
    const s3 = engine.ingest({
      source: 'C4',
      packId: 'valorant',
      kind: 'clutch',
      allyAlive: 1,
      enemyAlive: 0,
      focused: true,
      tsMs: 3000,
    });
    expect(s3.action).toBe('none');
    expect(s3.state.active).toBe(true);
    expect(s3.state.holdUntilMs).toBe(5000);

    // Still held before 5000ms
    expect(engine.tick(4500).action).toBe('none');
    // Released at >= 5000ms
    const rel = engine.tick(5000);
    expect(rel.action).toBe('release');
    expect(rel.state.active).toBe(false);
  });

  it('engages Genshin hard boss after 2000ms crimson sustain and rides out <5000ms cutscene dips', () => {
    const engine = new FocusModeEngine({ enabled: true, bossReleaseMs: 5000 });

    expect(
      engine.ingest({
        source: 'C4',
        packId: 'genshin-impact',
        kind: 'hard_boss',
        bossBarPresent: true,
        bossName: 'The Knave',
        focused: true,
        tsMs: 0,
      }).action
    ).toBe('none');

    const eng = engine.ingest({
      source: 'C4',
      packId: 'genshin-impact',
      kind: 'hard_boss',
      bossBarPresent: true,
      bossName: 'The Knave',
      focused: true,
      tsMs: 2000,
    });
    expect(eng.action).toBe('engage');
    expect(eng.state.reason).toContain('The Knave');

    // Cutscene dip < 5000ms stays engaged
    expect(
      engine.ingest({
        source: 'C4',
        packId: 'genshin-impact',
        kind: 'hard_boss',
        bossBarPresent: false,
        focused: true,
        tsMs: 5500,
      }).state.active
    ).toBe(true);

    // >= 5000ms absence releases
    const rel = engine.tick(7000);
    expect(rel.action).toBe('release');
    expect(rel.state.active).toBe(false);
  });

  it('stays idle when disabled', () => {
    const engine = new FocusModeEngine({ enabled: false });
    const res = engine.ingest({
      source: 'C1',
      packId: 'counter-strike-2',
      kind: 'clutch',
      allyAlive: 1,
      enemyAlive: 4,
      focused: true,
      tsMs: 1000,
    });
    expect(res.state.active).toBe(false);
    expect(res.action).toBe('none');
  });
});
