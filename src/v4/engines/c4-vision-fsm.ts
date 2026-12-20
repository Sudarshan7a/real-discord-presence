import type { TelemetryBus } from '../telemetry-bus';
import type { VisionTickEvent } from '../vision-supervisor-v2';

export interface VisionStateRule {
  id: string;
  toState: string;
  requiredAnchors?: string[];
  requiredOcr?: Record<string, string>;
  requiredEmblem?: string;
  minConsecutiveTicks?: number;
  staticFields?: Record<string, unknown>;
}

export interface C4VisionFsmConfig {
  initialState?: string;
  ttlMs?: number;
  dictionary?: string[];
  maxLevenshtein?: number;
  states: VisionStateRule[];
}

export function levenshteinDistance(a: string, b: string): number {
  const alen = a.length;
  const blen = b.length;
  if (alen === 0) return blen;
  if (blen === 0) return alen;

  let prev = Array.from({ length: blen + 1 }, (_, i) => i);
  let curr = Array.from<number>({ length: blen + 1 }).fill(0);

  for (let i = 1; i <= alen; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= blen; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (curr[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost
      );
    }
    [prev, curr] = [curr, prev];
  }
  return prev[blen] ?? 0;
}

export function normalizeOcrWithDictionary(
  rawText: string,
  dictionary: string[],
  maxDist = 2
): string {
  const clean = rawText.trim();
  if (!clean || dictionary.length === 0) return clean;

  const lower = clean.toLowerCase();
  let bestWord = clean;
  let bestDist = Infinity;

  for (const entry of dictionary) {
    const entryLower = entry.toLowerCase();
    if (lower === entryLower) return entry;
    const dist = levenshteinDistance(lower, entryLower);
    if (dist <= maxDist && dist < bestDist) {
      bestDist = dist;
      bestWord = entry;
    }
  }
  return bestWord;
}

export class C4VisionFsmEngine {
  private currentState: string;
  private consecutiveHits = new Map<string, number>();

  constructor(
    private readonly packId: string,
    private readonly config: C4VisionFsmConfig,
    private readonly bus: TelemetryBus
  ) {
    this.currentState = config.initialState ?? 'menu';
  }

  public getState(): string {
    return this.currentState;
  }

  public processTick(tick: VisionTickEvent): { transitioned: boolean; state: string; fields: Record<string, unknown> } {
    const dictionary = this.config.dictionary ?? [];
    const maxDist = this.config.maxLevenshtein ?? 2;

    const normalizedOcr: Record<string, string> = {};
    for (const [regionId, hit] of Object.entries(tick.ocr)) {
      normalizedOcr[regionId] = normalizeOcrWithDictionary(hit.text, dictionary, maxDist);
    }

    let matchedRule: VisionStateRule | null = null;
    for (const rule of this.config.states) {
      if (this.ruleMatches(rule, tick, normalizedOcr)) {
        const count = (this.consecutiveHits.get(rule.id) ?? 0) + 1;
        this.consecutiveHits.set(rule.id, count);
        const needed = Math.max(1, rule.minConsecutiveTicks ?? 2);
        if (count >= needed) {
          matchedRule = rule;
          break;
        }
      } else {
        this.consecutiveHits.set(rule.id, 0);
      }
    }

    const prevState = this.currentState;
    if (matchedRule) {
      this.currentState = matchedRule.toState;
    }

    const fields: Record<string, unknown> = {
      mode: this.currentState,
      ...matchedRule?.staticFields,
    };

    for (const [k, text] of Object.entries(normalizedOcr)) {
      if (text) fields[k] = text;
    }

    const emblemLabels = Object.values(tick.emblems).map((e) => e.label);
    if (emblemLabels.length > 0) {
      fields['emblems'] = emblemLabels;
      if (!fields['lobbyAvgRank']) {
        fields['lobbyAvgRank'] = emblemLabels[0];
      }
    }

    if (matchedRule || Object.keys(normalizedOcr).length > 0 || emblemLabels.length > 0) {
      this.bus.publish({
        packId: this.packId,
        channel: 'C4',
        tsMs: tick.tsMs,
        ttlMs: this.config.ttlMs ?? 15_000,
        source: 'c4-vision-fsm',
        fields,
      });
    }

    return {
      transitioned: this.currentState !== prevState,
      state: this.currentState,
      fields,
    };
  }

  private ruleMatches(
    rule: VisionStateRule,
    tick: VisionTickEvent,
    normalizedOcr: Record<string, string>
  ): boolean {
    if (rule.requiredAnchors) {
      for (const anchorId of rule.requiredAnchors) {
        if (!tick.anchors[anchorId]) return false;
      }
    }
    if (rule.requiredOcr) {
      for (const [regionId, regexStr] of Object.entries(rule.requiredOcr)) {
        const val = normalizedOcr[regionId] ?? '';
        if (!val || !new RegExp(regexStr, 'i').test(val)) return false;
      }
    }
    if (rule.requiredEmblem) {
      const hit = Object.values(tick.emblems).some((e) => e.label.toLowerCase().includes(rule.requiredEmblem!.toLowerCase()));
      if (!hit) return false;
    }
    return true;
  }
}
