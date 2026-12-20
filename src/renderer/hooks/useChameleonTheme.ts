import { useEffect } from 'react';

type AccentPair = readonly [string, string];

const accentCache = new Map<string, AccentPair>();

function toHex(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
}

function scoreVibrancy(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;
  const lum = (max + min) / 510;
  // Favor saturated mid-bright hues that read cleanly on matte-dark surfaces.
  return sat * (1 - Math.abs(lum - 0.52) * 1.4);
}

function extractTopTwoAccents(img: HTMLImageElement): AccentPair | null {
  const canvas = document.createElement('canvas');
  canvas.width = 24;
  canvas.height = 24;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, 24, 24);
  const data = ctx.getImageData(0, 0, 24, 24).data;
  const buckets = new Map<string, { r: number; g: number; b: number; weight: number }>();

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] ?? 0;
    if (a < 180) continue;
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const vib = scoreVibrancy(r, g, b);
    if (vib < 0.22) continue;
    const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
    const prev = buckets.get(key) ?? { r: 0, g: 0, b: 0, weight: 0 };
    prev.r += r * vib;
    prev.g += g * vib;
    prev.b += b * vib;
    prev.weight += vib;
    buckets.set(key, prev);
  }

  const ranked = Array.from(buckets.values())
    .sort((a, b) => b.weight - a.weight)
    .map((b) => `#${toHex(b.r / b.weight)}${toHex(b.g / b.weight)}${toHex(b.b / b.weight)}`);

  const first = ranked[0];
  if (!first) return null;
  const second = ranked.find((c) => c !== first) ?? first;
  return [first, second];
}

function applyCssAccents(pair: AccentPair | null): void {
  const root = document.documentElement;
  if (!pair) {
    root.style.removeProperty('--chameleon-accent-1');
    root.style.removeProperty('--chameleon-accent-2');
    return;
  }
  root.style.setProperty('--chameleon-accent-1', pair[0]);
  root.style.setProperty('--chameleon-accent-2', pair[1]);
}

/**
 * Adaptive Chameleon Theme: samples the top 2 accent colors from the active game icon
 * (cached per `appId`, graceful CORS fallback if a CDN blocks canvas pixel readback).
 */
export function useChameleonTheme(appId?: string | null, iconUrl?: string | null): void {
  useEffect(() => {
    const key = appId?.trim();
    if (!key || !iconUrl || !iconUrl.startsWith('https://')) {
      applyCssAccents(null);
      return;
    }

    const cached = accentCache.get(key);
    if (cached) {
      applyCssAccents(cached);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (cancelled) return;
      try {
        const pair = extractTopTwoAccents(img);
        if (pair) {
          accentCache.set(key, pair);
          applyCssAccents(pair);
        }
      } catch {
        // Cross-origin canvas taint fallback — preserve default matte-dark accents.
        applyCssAccents(null);
      }
    };
    img.onerror = () => {
      if (!cancelled) applyCssAccents(null);
    };
    img.src = iconUrl;

    return () => {
      cancelled = true;
    };
  }, [appId, iconUrl]);
}
