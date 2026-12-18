import type { GameActivityPack, SocialValuePillar } from '@shared/pack-schema';
import type { SavedGame } from '@shared/types';
import type { ClusterBadge } from '@/store/presenceTypes';

export type LibraryFilterMode = 'all' | 'flagship' | 'live' | 'pinned';
export type PackTier = 'user' | 'curated' | 'archetype' | 'catalog';

export interface GameCatalogItem {
  id: string;
  title: string;
  clientId: string;
  iconUrl: string | null;
  aliases: string[];
  aliasesJoined: string;
  genreArchetype: string;
  clusterBadge: Exclude<ClusterBadge, 'manual'> | null;
  packTier: PackTier;
  isCurated: boolean;
  isLiveAuto: boolean;
  isPinned: boolean;
  isSaved: boolean;
  regionTag?: string;
  pack?: GameActivityPack;
  savedGame?: SavedGame;
}

export interface ActivitySearchItem {
  id: string;
  gameId: string;
  gameTitle: string;
  activityId: string;
  activityLabel: string;
  compositeTarget: string;
  pillars: SocialValuePillar[];
  clusterBadge: Exclude<ClusterBadge, 'manual'> | null;
  packTier: PackTier;
  slots: Record<string, string>;
  soloLocked: boolean;
}

export interface FlowSearchItem {
  id: string;
  gameId: string;
  gameTitle: string;
  flowId: string;
  flowName: string;
  stepCount: number;
  compositeTarget: string;
}

export function sanitizeHttpsUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed.startsWith('https://')) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function getGameInitials(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'GP';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
}

export function getMonogramColors(gameId: string): { bg: string; fg: string } {
  let hash = 0;
  for (let i = 0; i < gameId.length; i++) {
    hash = (hash * 31 + gameId.charCodeAt(i)) >>> 0;
  }
  const hue = (hash % 360);
  return {
    bg: `oklch(0.22 0.035 ${hue})`,
    fg: `oklch(0.82 0.055 ${hue})`,
  };
}
