/**
 * Curated regional, romanized, and native-script aliases mapped to canonical Discord catalog titles.
 */
const ALIAS_GROUPS: ReadonlyArray<{ aliases: string[]; canonicalTitles: string[] }> = [
  { aliases: ['mingchao', 'wuwa', '鸣潮'], canonicalTitles: ['Wuthering Waves'] },
  {
    aliases: ['yanyun', 'yanyun shiliu sheng', '燕云十六声'],
    canonicalTitles: ['Where Winds Meet'],
  },
  { aliases: ['zzz', 'juequling', '绝区零'], canonicalTitles: ['Zenless Zone Zero'] },
  { aliases: ['genshin', 'yuanshen', '原神'], canonicalTitles: ['Genshin Impact'] },
  {
    aliases: ['hsr', 'xingqiong', '崩坏：星穹铁道', '崩坏星穹铁道'],
    canonicalTitles: ['Honkai: Star Rail'],
  },
  { aliases: ['stalzone', 'stalcraft'], canonicalTitles: ['STALCRAFT: X', 'STALZONE'] },
  { aliases: ['val', 'valo'], canonicalTitles: ['VALORANT'] },
  { aliases: ['cs2', 'csgo'], canonicalTitles: ['Counter-Strike 2'] },
  { aliases: ['lol'], canonicalTitles: ['League of Legends'] },
  { aliases: ['gta5', 'gtav'], canonicalTitles: ['Grand Theft Auto V'] },
  { aliases: ['mc'], canonicalTitles: ['Minecraft'] },
  { aliases: ['petit planet', '星布谷地'], canonicalTitles: ['Petit Planet'] },
];

const EXACT_ALIAS_MAP = new Map<string, string[]>();
const NORMALIZED_ENTRIES: Array<{ aliasLower: string; targetsLower: string[] }> = [];

export function normalizeCatalogQuery(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\s:_-]+/g, ' ');
}

for (const group of ALIAS_GROUPS) {
  const targetsLower = group.canonicalTitles.map((t) => t.toLowerCase());
  for (const alias of group.aliases) {
    const key = normalizeCatalogQuery(alias);
    const existing = EXACT_ALIAS_MAP.get(key) ?? [];
    for (const target of targetsLower) {
      if (!existing.includes(target)) existing.push(target);
    }
    EXACT_ALIAS_MAP.set(key, existing);
    NORMALIZED_ENTRIES.push({ aliasLower: key, targetsLower });
  }
}

export interface ExpandedCatalogQuery {
  rawLower: string;
  normalized: string;
  aliasTargetsLower: string[];
}

export function expandCatalogQuery(query: string): ExpandedCatalogQuery {
  const rawLower = query.trim().toLowerCase();
  const normalized = normalizeCatalogQuery(query);
  const targets = new Set<string>();

  const exact = EXACT_ALIAS_MAP.get(normalized) ?? EXACT_ALIAS_MAP.get(rawLower);
  if (exact) {
    for (const t of exact) targets.add(t);
  } else if (normalized.length >= 2) {
    for (const entry of NORMALIZED_ENTRIES) {
      if (entry.aliasLower.startsWith(normalized) || entry.aliasLower === normalized) {
        for (const t of entry.targetsLower) targets.add(t);
      }
    }
  }

  return {
    rawLower,
    normalized,
    aliasTargetsLower: [...targets],
  };
}
