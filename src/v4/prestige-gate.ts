import type { GameDossier, PrestigeThreshold } from '../shared/dossier-schema';
import type { PrestigePolicy, PrestigeVerdict } from './telemetry-types';

const SUPPRESSED_RANK_FIELDS = new Set([
  'rankTier',
  'lobbyAvgRank',
  'elo',
  'rating',
  'mmr',
  'division',
  'prestigeLabel',
  'rankBadge',
  'faceitLevel',
]);

const RANK_TIERS_ORDERED: string[][] = [
  ['iron', 'bronze', 'silver', 'gold', 'platinum', 'diamond', 'ascendant', 'immortal', 'radiant'],
  ['iron', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'challenger'],
  ['copper', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'champion'],
  ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'master', 'grandmaster', 'champion', 'top 500'],
  ['rookie', 'bronze', 'silver', 'gold', 'platinum', 'diamond', 'master', 'apex predator'],
  ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'champion', 'grand champion', 'supersonic legend'],
  ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'crimson', 'iridescent', 'top 250'],
  ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'elite', 'champion', 'unreal'],
  ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'celestial', 'eternity', 'one above all'],
  ['initiate', 'seeker', 'alchemist', 'arcanist', 'ritualist', 'emissary', 'archon', 'oracle', 'phantom', 'ascendant', 'eternus'],
  ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'conqueror'],
  ['rookie', 'iron', 'bronze', 'silver', 'gold', 'platinum', 'diamond', 'master', 'legend'],
  ['beginner', 'brawler', 'warrior', 'vanquisher', 'garyu', 'mighty ruler', 'fujin', 'kishin', 'bushin', 'tekken king', 'tekken emperor', 'tekken god', 'tekken god supreme', 'god of destruction'],
];

export function parseRankOrders(raw: string): Array<{ ladderIdx: number; score: number }> {
  const norm = raw.trim().toLowerCase();
  if (!norm) return [];

  const matches: Array<{ ladderIdx: number; score: number }> = [];
  for (let idx = 0; idx < RANK_TIERS_ORDERED.length; idx++) {
    const ladder = RANK_TIERS_ORDERED[idx];
    if (!ladder) continue;
    for (let tierIdx = ladder.length - 1; tierIdx >= 0; tierIdx--) {
      const name = ladder[tierIdx];
      if (!name) continue;
      if (norm.includes(name)) {
        let sub = 0;
        const romanMatch = norm.match(/\b(iii|ii|i)\b/);
        const numMatch = norm.match(/\b([1-5])\b/);
        if (romanMatch?.[1] === 'iii') sub = 0.3;
        else if (romanMatch?.[1] === 'ii') sub = 0.2;
        else if (romanMatch?.[1] === 'i') sub = 0.1;
        else if (numMatch?.[1]) sub = Number(numMatch[1]) * 0.1;
        matches.push({ ladderIdx: idx, score: tierIdx + sub });
        break;
      }
    }
  }
  return matches;
}

function meetsRankThreshold(candidate: string, threshold: string): boolean {
  const cList = parseRankOrders(candidate);
  const tList = parseRankOrders(threshold);
  for (const c of cList) {
    for (const t of tList) {
      if (c.ladderIdx === t.ladderIdx) {
        return c.score >= t.score;
      }
    }
  }
  return candidate.trim().toLowerCase().includes(threshold.trim().toLowerCase());
}

function extractNumericMetric(fields: Record<string, unknown>): number | null {
  const keys = ['numericMetric', 'floor', 'pitTier', 'corruption', 'elo', 'rating', 'mmr', 'premierRating', 'ante', 'hazard', 'difficulty', 'protocol', 'irating', 'stars', 'score', 'delveDepth', 'day', 'stage', 'act'];
  for (const k of keys) {
    const v = fields[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && /^-?\d+(?:\.\d+)?$/.test(v.trim())) return Number(v.trim());
  }
  return null;
}

function extractFlags(fields: Record<string, unknown>): Set<string> {
  const flags = new Set<string>();
  const rawFlags = fields['flags'];
  if (Array.isArray(rawFlags)) {
    for (const f of rawFlags) {
      if (typeof f === 'string') flags.add(f.toLowerCase());
    }
  }
  for (const [k, v] of Object.entries(fields)) {
    if (v === true) flags.add(k.toLowerCase());
    if (typeof v === 'string' && v.trim().length > 0) {
      flags.add(`${k.toLowerCase()}:${v.trim().toLowerCase()}`);
      flags.add(v.trim().toLowerCase());
    }
  }
  return flags;
}

function matchesGate(gate: PrestigeThreshold, fields: Record<string, unknown>): boolean {
  const flags = extractFlags(fields);
  if (gate.requiredFlags.length > 0) {
    const allPresent = gate.requiredFlags.every((req) => flags.has(req.toLowerCase()));
    if (!allPresent) return false;
  }

  if (gate.minRankTier) {
    const rankCandidate =
      (typeof fields['rankTier'] === 'string' && fields['rankTier']) ||
      (typeof fields['lobbyAvgRank'] === 'string' && fields['lobbyAvgRank']) ||
      '';
    if (!rankCandidate || !meetsRankThreshold(rankCandidate, gate.minRankTier)) {
      return false;
    }
  }

  if (gate.minNumericMetric !== undefined) {
    const metric = extractNumericMetric(fields);
    if (metric === null || metric < gate.minNumericMetric) {
      return false;
    }
  }

  return true;
}

export class PrestigeGate {
  public evaluate(
    dossier: GameDossier,
    fields: Record<string, unknown>,
    policy: PrestigePolicy = 'strict'
  ): PrestigeVerdict {
    if (policy === 'off') {
      return {
        promoted: true,
        suppressed: false,
        gateId: 'policy-off',
        label: null,
        reason: 'Prestige policy set to off',
        sanitizedFields: { ...fields },
      };
    }

    if (dossier.prestigeGates.length === 0) {
      return {
        promoted: true,
        suppressed: false,
        gateId: null,
        label: null,
        reason: 'No prestige gate configured for dossier',
        sanitizedFields: { ...fields },
      };
    }

    for (const gate of dossier.prestigeGates) {
      if (matchesGate(gate, fields)) {
        return {
          promoted: true,
          suppressed: false,
          gateId: gate.id,
          label: gate.label,
          reason: `Verified prestige gate '${gate.id}' (${gate.label})`,
          sanitizedFields: { ...fields, prestigeLabel: gate.label },
        };
      }
    }

    const sanitized: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      if (!SUPPRESSED_RANK_FIELDS.has(k)) {
        sanitized[k] = v;
      }
    }

    return {
      promoted: false,
      suppressed: true,
      gateId: dossier.prestigeGates[0]?.id ?? null,
      label: null,
      reason: `Below prestige threshold (${dossier.prestigeGates.map((g) => g.label).join(' / ')})`,
      sanitizedFields: sanitized,
    };
  }
}
