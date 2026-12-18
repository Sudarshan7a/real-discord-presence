import { describe, expect, it } from 'vitest';
import {
  clampNormalizedRect,
  computeVirtual16x9Bounds,
  nudgeRect,
  validateRegexPattern,
} from '../src/renderer/features/vision/roiMath';

describe('Phase UI-06: roiMath pure coordinate utilities', () => {
  it('clamps normalized ROI rects strictly within [0, 1]', () => {
    const clamped = clampNormalizedRect({ x: -0.2, y: 0.95, w: 0.5, h: 0.2 });
    expect(clamped.x).toBe(0);
    expect(clamped.y).toBeCloseTo(0.8, 3);
    expect(clamped.w).toBe(0.5);
    expect(clamped.h).toBe(0.2);
  });

  it('computes centered virtual-16x9 bounds on 21:9 ultrawide frames', () => {
    const bounds = computeVirtual16x9Bounds(3440, 1440);
    expect(bounds.h).toBe(1440);
    expect(bounds.w).toBe(2560);
    expect(bounds.x).toBe(440);
    expect(bounds.y).toBe(0);
  });

  it('nudges ROI coordinates by pixel delta within bounds', () => {
    const next = nudgeRect({ x: 0.1, y: 0.2, w: 0.2, h: 0.1 }, 10, -10, {
      x: 0,
      y: 0,
      w: 1000,
      h: 500,
    });
    expect(next.x).toBeCloseTo(0.11, 3);
    expect(next.y).toBeCloseTo(0.18, 3);
  });

  it('rejects invalid regexes and nested-quantifier backtracking', () => {
    expect(validateRegexPattern('Stygian Onslaught')).toBeNull();
    expect(validateRegexPattern('(a+)+')).toContain('backtracking');
    expect(validateRegexPattern('[unclosed')).not.toBeNull();
  });
});
