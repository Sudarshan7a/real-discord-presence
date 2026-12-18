export interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PixelBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

const MIN_SIZE = 0.01;

export function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

export function clampNormalizedRect(rect: NormalizedRect): NormalizedRect {
  const w = Math.max(MIN_SIZE, Math.min(1, Number.isFinite(rect.w) ? rect.w : MIN_SIZE));
  const h = Math.max(MIN_SIZE, Math.min(1, Number.isFinite(rect.h) ? rect.h : MIN_SIZE));
  const x = Math.max(0, Math.min(1 - w, Number.isFinite(rect.x) ? rect.x : 0));
  const y = Math.max(0, Math.min(1 - h, Number.isFinite(rect.y) ? rect.y : 0));
  return {
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    w: Number(w.toFixed(4)),
    h: Number(h.toFixed(4)),
  };
}

export function computeVirtual16x9Bounds(frameW: number, frameH: number): PixelBounds {
  if (frameW <= 0 || frameH <= 0) return { x: 0, y: 0, w: 0, h: 0 };
  const targetRatio = 16 / 9;
  const currentRatio = frameW / frameH;
  if (Math.abs(currentRatio - targetRatio) < 0.01) {
    return { x: 0, y: 0, w: frameW, h: frameH };
  }
  if (currentRatio > targetRatio) {
    const w = frameH * targetRatio;
    return { x: (frameW - w) / 2, y: 0, w, h: frameH };
  }
  const h = frameW / targetRatio;
  return { x: 0, y: (frameH - h) / 2, w: frameW, h };
}

export function normalizedToPixelRect(
  rect: NormalizedRect,
  bounds: PixelBounds
): PixelBounds {
  return {
    x: bounds.x + rect.x * bounds.w,
    y: bounds.y + rect.y * bounds.h,
    w: rect.w * bounds.w,
    h: rect.h * bounds.h,
  };
}

export function pixelToNormalizedRect(
  px: PixelBounds,
  bounds: PixelBounds
): NormalizedRect {
  if (bounds.w <= 0 || bounds.h <= 0) return { x: 0, y: 0, w: 0.1, h: 0.1 };
  return clampNormalizedRect({
    x: (px.x - bounds.x) / bounds.w,
    y: (px.y - bounds.y) / bounds.h,
    w: px.w / bounds.w,
    h: px.h / bounds.h,
  });
}

export function nudgeRect(
  rect: NormalizedRect,
  dxPx: number,
  dyPx: number,
  bounds: PixelBounds
): NormalizedRect {
  if (bounds.w <= 0 || bounds.h <= 0) return rect;
  return clampNormalizedRect({
    ...rect,
    x: rect.x + dxPx / bounds.w,
    y: rect.y + dyPx / bounds.h,
  });
}

export function getRoiHandles(r: PixelBounds): Array<[number, number]> {
  const mx = r.x + r.w / 2;
  const my = r.y + r.h / 2;
  return [
    [r.x, r.y],
    [mx, r.y],
    [r.x + r.w, r.y],
    [r.x + r.w, my],
    [r.x + r.w, r.y + r.h],
    [mx, r.y + r.h],
    [r.x, r.y + r.h],
    [r.x, my],
  ];
}

export function validateRegexPattern(pattern: string): string | null {
  const trimmed = pattern.trim();
  if (!trimmed) return null;
  // Guard obvious nested quantifier backtracking like (a+)+ or (.*)*
  if (/\([^)]*[+*][^)]*\)[+*{]/.test(trimmed)) {
    return 'Potential catastrophic backtracking in regex';
  }
  try {
    new RegExp(trimmed, 'i');
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : 'Invalid regular expression';
  }
}
