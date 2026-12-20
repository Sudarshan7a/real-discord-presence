import { isStrictHttpsUrl } from './pack-schema';

export interface AnimatedVibePack {
  id: string;
  label: string;
  style: 'companion' | 'holographic';
  description: string;
  defaultStatusDisplayType: 0 | 1 | 2;
  /** Optional user-supplied HTTPS animated WebP / GIF / AVIF URLs (never 404 defaults). */
  idleAssetUrl: string;
  activeAssetUrl: string;
  hypedAssetUrl: string;
}

export const BUILTIN_VIBE_PACKS: readonly AnimatedVibePack[] = [
  {
    id: 'sleepy-hyped-companion',
    label: 'Sleepy / Hyped Companion',
    style: 'companion',
    description: 'Cozy animated companion states: sleepy idle, focused active, hyped clutch.',
    defaultStatusDisplayType: 2,
    idleAssetUrl: '',
    activeAssetUrl: '',
    hypedAssetUrl: '',
  },
  {
    id: 'sleek-holographic-foil',
    label: 'Sleek Holographic Foil',
    style: 'holographic',
    description: 'Minimal iridescent foil frames suited for ranked/endgame prestige cards.',
    defaultStatusDisplayType: 2,
    idleAssetUrl: '',
    activeAssetUrl: '',
    hypedAssetUrl: '',
  },
];

const ANIMATED_EXT_RE = /\.(webp|gif|avif)(?:\?.*)?$/i;

export function isValidAnimatedAssetUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return isStrictHttpsUrl(trimmed) && ANIMATED_EXT_RE.test(trimmed);
}

export function resolveVibeAssetUrl(
  pack: AnimatedVibePack,
  mood: 'idle' | 'active' | 'hyped'
): string | undefined {
  const candidate =
    mood === 'hyped'
      ? pack.hypedAssetUrl
      : mood === 'idle'
        ? pack.idleAssetUrl
        : pack.activeAssetUrl;
  return isValidAnimatedAssetUrl(candidate) ? candidate.trim() : undefined;
}
