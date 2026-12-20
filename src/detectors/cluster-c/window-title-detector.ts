import type { DetectedGameState, DetectorPlugin, GameActivityPack } from '../../shared/pack-schema';

export const WINDOW_TITLE_GAME_IDS = [
  'minecraft',
  'hytale',
  'world-of-warcraft',
  'geometry-dash',
  'stardew-valley',
  'the-sims-4',
  'cyberpunk-2077',
  'rocket-league',
] as const;

export function sanitizeWindowText(value: string, maxLen = 96): string {
  const noCtl = Array.from(value, (ch) => {
    const code = ch.charCodeAt(0);
    return code <= 0x1f || code === 0x7f ? ' ' : ch;
  }).join('');
  return noCtl.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function makeState(
  gameId: string,
  activityId: string,
  slots: Record<string, string>,
  now: number,
  sourceLabel = 'Window Title Parser'
): DetectedGameState {
  return {
    gameId,
    cluster: 'C_WINDOW_MOD',
    priority: 'DETECTOR_TIER_C',
    activityId,
    slots,
    confidence: 0.75,
    detectedAt: now,
    sourceLabel,
  };
}

export function parseWindowTitle(gameId: string, rawTitle: string, now = Date.now()): DetectedGameState | null {
  const title = sanitizeWindowText(rawTitle, 180);
  if (!title) return null;

  switch (gameId) {
    case 'minecraft': {
      if (!/minecraft/i.test(title)) return null;
      const edition = /bedrock/i.test(title) ? 'Bedrock' : 'Java Edition';
      const isCreative = /\bcreative\b/i.test(title);
      const slots: Record<string, string> = { edition };
      if (/nether/i.test(title)) slots.dimension = 'The Nether';
      else if (/\bthe end\b/i.test(title)) slots.dimension = 'The End';
      else slots.dimension = /multiplayer|realm/i.test(title) ? 'SMP Overworld' : 'Overworld';
      return makeState(gameId, isCreative ? 'creative-build' : 'survival-smp', isCreative ? {} : slots, now);
    }
    case 'hytale': {
      if (!/hytale/i.test(title)) return null;
      if (/minigame/i.test(title)) {
        return makeState(gameId, 'minigames', {}, now);
      }
      const zoneMatch = title.match(/hytale(?:\s*[-:|]\s*(?:adventure(?:\s*mode)?\s*[-:|]?\s*)?)([A-Za-z0-9 '&-]+)/i);
      const slots: Record<string, string> = {};
      if (zoneMatch?.[1]) {
        slots.zone = sanitizeWindowText(zoneMatch[1], 48);
      }
      return makeState(gameId, 'adventure-mode', slots, now);
    }
    case 'world-of-warcraft': {
      if (!/world of warcraft|warcraft/i.test(title)) return null;
      const edition = /classic/i.test(title) ? 'Classic' : 'Retail';
      const slots: Record<string, string> = { edition };
      const zoneMatch = title.match(/-\s*([A-Za-z0-9 ':&]+)$/);
      if (zoneMatch?.[1] && !/warcraft/i.test(zoneMatch[1])) {
        slots.activity = sanitizeWindowText(zoneMatch[1], 48);
      }
      return makeState(gameId, 'midnight-raid', slots, now);
    }
    case 'geometry-dash': {
      if (!/geometry dash/i.test(title)) return null;
      const slots: Record<string, string> = {};
      const detail = title.match(/geometry dash\s*[-:|]\s*(.+?)(?:\s*\((\d{1,3})%\))?$/i);
      if (detail?.[1]) slots.level = sanitizeWindowText(detail[1], 48);
      if (detail?.[2]) slots.pct = `${Math.min(100, Number(detail[2]))}%`;
      if (/extreme demon/i.test(title)) slots.difficulty = 'Extreme Demon';
      else if (/insane demon/i.test(title)) slots.difficulty = 'Insane Demon';
      return makeState(gameId, 'demon-grind', slots, now);
    }
    case 'stardew-valley': {
      if (!/stardew valley/i.test(title)) return null;
      const slots: Record<string, string> = {};
      const seasonMatch = title.match(/\b(Spring|Summer|Fall|Winter)\b/i);
      if (seasonMatch?.[1]) {
        const s = seasonMatch[1];
        slots.season = s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
      }
      const locMatch = title.match(/(?:-\s*)([A-Za-z0-9 ']+)$/);
      if (locMatch?.[1] && !/stardew valley/i.test(locMatch[1])) {
        slots.location = sanitizeWindowText(locMatch[1], 48);
      }
      return makeState(gameId, 'pelican-town', slots, now);
    }
    case 'the-sims-4': {
      if (!/the sims 4|sims 4/i.test(title)) return null;
      if (/build(?:\s*[&/]\s*buy)?\s*mode|create a sim|\bcas\b/i.test(title)) {
        return makeState(gameId, 'build-buy', {}, now);
      }
      const slots: Record<string, string> = {};
      const worldMatch = title.match(/(?:sims 4\s*[-:|]\s*)([A-Za-z0-9 ']+)$/i);
      if (worldMatch?.[1]) slots.world = sanitizeWindowText(worldMatch[1], 48);
      return makeState(gameId, 'live-mode', slots, now);
    }
    case 'cyberpunk-2077': {
      if (!/cyberpunk 2077/i.test(title)) return null;
      const slots: Record<string, string> = {};
      const districtMatch = title.match(/cyberpunk 2077(?:\s*\(c\)[^-:|]*)?\s*[-:|]\s*([A-Za-z0-9 ']+)$/i);
      if (districtMatch?.[1]) slots.district = sanitizeWindowText(districtMatch[1], 48);
      return makeState(gameId, 'night-city', slots, now);
    }
    case 'rocket-league': {
      if (!/rocket league/i.test(title)) return null;
      const slots: Record<string, string> = {};
      const qMatch = title.match(/\b(Ranked\s+[123]v[123]|Casual\s+[123]v[123]|Tournaments?|Hoops|Rumble|Dropshot)\b/i);
      if (qMatch?.[1]) slots.queue = sanitizeWindowText(qMatch[1], 32);
      return makeState(gameId, 'ranked-soccar', slots, now);
    }
    default:
      return null;
  }
}

export class WindowTitleDetector implements DetectorPlugin {
  public readonly id = 'cluster-c-window-title';
  public readonly cluster = 'C_WINDOW_MOD' as const;
  public readonly gameIds = [...WINDOW_TITLE_GAME_IDS];

  private readonly getTitleFn?: (pack: GameActivityPack) => Promise<string | null> | string | null;

  constructor(options?: { getWindowTitle?: (pack: GameActivityPack) => Promise<string | null> | string | null }) {
    this.getTitleFn = options?.getWindowTitle;
  }

  public async poll(pack: GameActivityPack, context?: { windowTitle?: string }): Promise<DetectedGameState | null> {
    if (!this.gameIds.includes(pack.gameId as (typeof WINDOW_TITLE_GAME_IDS)[number])) {
      return null;
    }
    const rawTitle = context?.windowTitle ?? (this.getTitleFn ? await this.getTitleFn(pack) : null);
    if (!rawTitle) return null;
    return parseWindowTitle(pack.gameId, rawTitle);
  }
}
