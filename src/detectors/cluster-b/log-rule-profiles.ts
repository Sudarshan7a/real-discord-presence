import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DetectedGameState, DetectorPlugin, GameActivityPack } from '../../shared/pack-schema';
import { LogTailEngine } from './log-tail-engine';
import { parseRobloxLogLine } from './roblox-corestrap-parser';

export interface LogLineRule {
  regex: RegExp;
  activityId: string;
  slots?: Record<string, number>;
  staticSlots?: Record<string, string>;
}

export interface LogRuleProfile {
  gameId: string;
  pathPatterns: string[];
  rules: LogLineRule[];
}

export const CLUSTER_B_LOG_PROFILES: ReadonlyArray<LogRuleProfile> = [
  {
    gameId: 'roblox',
    pathPatterns: ['%LocalAppData%\\Roblox\\logs\\*.log'],
    rules: [],
  },
  {
    gameId: 'path-of-exile-2',
    pathPatterns: [
      '%ProgramFiles(x86)%\\Steam\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt',
      '%LocalAppData%\\Programs\\Grinding Gear Games\\Path of Exile 2\\logs\\Client.txt',
    ],
    rules: [
      { regex: /You have entered ([A-Za-z0-9' -]+)\./, activityId: 'atlas-mapping', slots: { zone: 1 } },
      { regex: /is now level (\d+)/, activityId: 'atlas-mapping', slots: { level: 1 } },
    ],
  },
  {
    gameId: 'warframe',
    pathPatterns: ['%LocalAppData%\\Warframe\\EE.log'],
    rules: [
      { regex: /Host\.SetLevel\(([^)]+)\)/, activityId: 'steel-path-mission', slots: { node: 1 } },
      { regex: /Player has joined.*zone:\s*([A-Za-z0-9 _-]+)/i, activityId: 'steel-path-mission', slots: { node: 1 } },
    ],
  },
  {
    gameId: 'escape-from-tarkov',
    pathPatterns: ['%LocalAppData%\\Battlestate Games\\Escape from Tarkov\\Logs\\*application*.log'],
    rules: [
      { regex: /TRACE-NetworkGameCreate.*location:\s*([A-Za-z0-9_ -]+)/i, activityId: 'pvp-raid', slots: { map: 1 } },
      { regex: /HideoutController/, activityId: 'hideout-flea' },
    ],
  },
  {
    gameId: 'phasmophobia',
    pathPatterns: ['%USERPROFILE%\\AppData\\LocalLow\\Kinetic Games\\Phasmophobia\\Player.log'],
    rules: [
      { regex: /Level loaded:\s*([A-Za-z0-9' -]+)/, activityId: 'investigation', slots: { map: 1 } },
      { regex: /Returned to lobby/i, activityId: 'lobby' },
    ],
  },
  {
    gameId: 'r-e-p-o',
    pathPatterns: ['%USERPROFILE%\\AppData\\LocalLow\\semiwork\\REPO\\Player.log'],
    rules: [
      { regex: /Loaded Level\s+(\d+)/, activityId: 'extraction-level', slots: { level: 1 } },
      { regex: /Service Station|ShopState/i, activityId: 'service-station-shop' },
      { regex: /ArenaMode/i, activityId: 'arena-race' },
    ],
  },
  {
    gameId: 'peak',
    pathPatterns: ['%USERPROFILE%\\AppData\\LocalLow\\Landcrab\\PEAK\\Player.log'],
    rules: [
      { regex: /Entering Biome:\s*(Tropics|Alpine|Caldera|Gloom|The Citadel)/i, activityId: 'climbing', slots: { biome: 1 } },
      { regex: /Nadir.*4 Gems/i, activityId: 'secret-ending-nadir' },
    ],
  },
  {
    gameId: 'lethal-company',
    pathPatterns: ['%USERPROFILE%\\AppData\\LocalLow\\ZeekerssRBLX\\Lethal Company\\Player.log'],
    rules: [
      { regex: /Routing to moon:\s*([A-Za-z0-9-]+)/i, activityId: 'moon-quota-run', slots: { moon: 1 } },
      { regex: /71-Gordion|CompanyBuilding/i, activityId: 'company-building' },
    ],
  },
  {
    gameId: 'among-us',
    pathPatterns: ['%USERPROFILE%\\AppData\\LocalLow\\Innersloth\\Among Us\\Player.log'],
    rules: [
      { regex: /Joined game on map:\s*(The Skeld|Polus|The Airship|The Fungle)/i, activityId: 'classic', slots: { map: 1 } },
      { regex: /HideAndSeek/i, activityId: 'hide-n-seek' },
      { regex: /LobbyScene/i, activityId: 'waiting-lobby' },
    ],
  },
  {
    gameId: 'ready-or-not',
    pathPatterns: ['%LocalAppData%\\ReadyOrNot\\Saved\\Logs\\ReadyOrNot.log'],
    rules: [
      { regex: /LoadMap.*\/Maps\/([A-Za-z0-9_]+)/i, activityId: 'coop-mission', slots: { mission: 1 } },
      { regex: /Lobby_HQ|HQ_Briefing/i, activityId: 'hq-briefing' },
    ],
  },
  {
    gameId: 'subnautica-2',
    pathPatterns: ['%LocalAppData%\\Subnautica2\\Saved\\Logs\\Subnautica2.log'],
    rules: [
      { regex: /Entered Biome:\s*([A-Za-z0-9 ]+)/i, activityId: 'deep-dive', slots: { biome: 1 } },
    ],
  },
  {
    gameId: 'hollow-knight-silksong',
    pathPatterns: ['%USERPROFILE%\\AppData\\LocalLow\\Team Cherry\\Hollow Knight Silksong\\Player.log'],
    rules: [
      { regex: /Entering Scene:\s*([A-Za-z0-9_ -]+)/i, activityId: 'pharloom-run', slots: { zone: 1 } },
    ],
  },
];

export function expandWindowsPathVars(template: string): string {
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local');
  const appData = process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming');
  const progFiles86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';

  return template
    .replace(/%LocalAppData%/gi, localAppData)
    .replace(/%AppData%/gi, appData)
    .replace(/%USERPROFILE%/gi, home)
    .replace(/%ProgramFiles\(x86\)%/gi, progFiles86);
}

export function resolveNewestMatchingFile(patterns: string[]): string | null {
  let newestPath: string | null = null;
  let newestMtime = -1;

  for (const rawPattern of patterns) {
    const expanded = expandWindowsPathVars(rawPattern);
    if (!expanded.includes('*')) {
      try {
        const st = fs.statSync(expanded);
        if (st.isFile() && st.mtimeMs > newestMtime) {
          newestMtime = st.mtimeMs;
          newestPath = expanded;
        }
      } catch {
        // Missing path
      }
      continue;
    }

    const dir = path.dirname(expanded);
    const filePattern = path.basename(expanded).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    const re = new RegExp(`^${filePattern}$`, 'i');
    try {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isFile() || !re.test(entry.name)) continue;
        const full = path.join(dir, entry.name);
        const st = fs.statSync(full);
        if (st.mtimeMs > newestMtime) {
          newestMtime = st.mtimeMs;
          newestPath = full;
        }
      }
    } catch {
      // Missing directory
    }
  }

  return newestPath;
}

export function matchLogLines(
  gameId: string,
  lines: string[],
  rules: LogLineRule[],
  now = Date.now()
): DetectedGameState | null {
  let matched: DetectedGameState | null = null;

  for (const line of lines) {
    if (gameId === 'roblox') {
      const rblx = parseRobloxLogLine(line, now);
      if (rblx) matched = rblx;
      continue;
    }

    for (const rule of rules) {
      const m = rule.regex.exec(line);
      if (!m) continue;
      const slots: Record<string, string> = { ...(rule.staticSlots ?? {}) };
      if (rule.slots) {
        for (const [slotId, groupIdx] of Object.entries(rule.slots)) {
          if (m[groupIdx]) slots[slotId] = m[groupIdx]!.trim();
        }
      }
      matched = {
        gameId,
        cluster: 'B_LOG_TAIL',
        priority: 'DETECTOR_TIER_B',
        activityId: rule.activityId,
        slots,
        confidence: 0.9,
        detectedAt: now,
        sourceLabel: 'Read-Only Log Tail',
      };
    }
  }

  return matched;
}

export class ClusterBLogTailDetector implements DetectorPlugin {
  public readonly id = 'cluster-b-log-tail';
  public readonly cluster = 'B_LOG_TAIL' as const;
  public readonly gameIds = CLUSTER_B_LOG_PROFILES.map((p) => p.gameId);

  private readonly tailer = new LogTailEngine();
  private readonly profileMap = new Map(CLUSTER_B_LOG_PROFILES.map((p) => [p.gameId, p]));

  constructor(private readonly pathOverrides?: Record<string, string[]>) {}

  public async poll(pack: GameActivityPack): Promise<DetectedGameState | null> {
    const profile = this.profileMap.get(pack.gameId);
    if (!profile) return null;
    const patterns = this.pathOverrides?.[pack.gameId] ?? profile.pathPatterns;
    const targetFile = resolveNewestMatchingFile(patterns);
    if (!targetFile) return null;

    const lines = await this.tailer.readNewLines(targetFile);
    if (lines.length === 0) return null;
    return matchLogLines(pack.gameId, lines, profile.rules);
  }
}
