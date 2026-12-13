import type { GameActivityPack } from '../shared/pack-schema';

export interface CompoundPaletteMatch {
  pack: GameActivityPack;
  activityId: string;
  activityLabel: string;
  slotOverrides: Record<string, string>;
  score: number;
  subtitle: string;
}

function scoreTokenAgainstText(token: string, text: string): number {
  const normText = text.toLowerCase();
  if (!normText || !token) return 0;
  if (normText === token) return 40;
  const words = normText.split(/[\s:/-]+/);
  if (words.some((w) => w === token)) return 32;
  if (words.some((w) => w.startsWith(token))) return 22;
  if (normText.includes(token)) return 14;
  return 0;
}

export function rankCompoundPaletteQueries(
  rawQuery: string,
  packs: ReadonlyArray<GameActivityPack>,
  limit = 12
): CompoundPaletteMatch[] {
  const tokens = rawQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) return [];

  const results: CompoundPaletteMatch[] = [];

  for (const pack of packs) {
    const gameFields = [
      pack.title,
      pack.gameId,
      ...(pack.aliases?.short ?? []),
      ...(pack.aliases?.cn ?? []),
    ];

    let bestGameScore = 0;
    const gameMatchedTokens = new Set<string>();
    for (const token of tokens) {
      let tokenMax = 0;
      for (const field of gameFields) {
        tokenMax = Math.max(tokenMax, scoreTokenAgainstText(token, field));
      }
      if (tokenMax > 0) {
        bestGameScore += tokenMax;
        gameMatchedTokens.add(token);
      }
    }

    for (const act of pack.activities) {
      let score = bestGameScore;
      const matchedTokens = new Set<string>(gameMatchedTokens);
      const chosenSlots: Record<string, string> = {};

      for (const token of tokens) {
        if (gameMatchedTokens.has(token)) continue;
        let actBest = Math.max(
          scoreTokenAgainstText(token, act.label),
          scoreTokenAgainstText(token, act.id),
          scoreTokenAgainstText(token, act.category)
        );
        if (actBest > 0) {
          score += actBest;
          matchedTokens.add(token);
        }

        for (const slot of Object.values(act.slots)) {
          for (const opt of slot.options) {
            const slotScore = scoreTokenAgainstText(token, opt);
            if (slotScore > 0) {
              score += slotScore + 6;
              matchedTokens.add(token);
              if (!chosenSlots[slot.id]) chosenSlots[slot.id] = opt;
            }
          }
        }
      }

      if (matchedTokens.size === tokens.length && score > 0) {
        // Exact full query boost
        const combined = `${pack.title} ${act.label} ${Object.values(chosenSlots).join(' ')}`.toLowerCase();
        if (combined.includes(tokens.join(' '))) score += 25;

        const slotSummary = Object.values(chosenSlots).join(' · ');
        results.push({
          pack,
          activityId: act.id,
          activityLabel: act.label,
          slotOverrides: chosenSlots,
          score,
          subtitle: slotSummary ? `${act.label} (${slotSummary})` : act.label,
        });
      }
    }
  }

  results.sort((a, b) => b.score - a.score || a.pack.title.localeCompare(b.pack.title));
  return results.slice(0, limit);
}
