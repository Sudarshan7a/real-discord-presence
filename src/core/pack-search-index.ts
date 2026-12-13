import type { ResolvedPack } from './pack-registry';
import type { GameActivityPack } from '../shared/pack-schema';

interface IndexedPackEntry {
  resolved: ResolvedPack;
  titleLower: string;
  gameIdLower: string;
  aliasesLower: string[];
  executablesLower: string[];
}

export class PackSearchIndex {
  private entries: IndexedPackEntry[] = [];
  private readonly exactMap = new Map<string, ResolvedPack[]>();

  constructor(packs: ResolvedPack[] = []) {
    this.rebuild(packs);
  }

  public rebuild(packs: ResolvedPack[]): void {
    this.exactMap.clear();
    this.entries = packs.map((resolved) => {
      const p = resolved.pack;
      const titleLower = p.title.toLowerCase();
      const gameIdLower = p.gameId.toLowerCase();
      const aliasesLower = [
        ...(p.aliases.cn ?? []),
        ...(p.aliases.jp ?? []),
        ...(p.aliases.kr ?? []),
        ...(p.aliases.short ?? []),
      ].map((a) => a.trim().toLowerCase());
      const executablesLower = p.executables.map((e) => e.trim().toLowerCase());

      const addExact = (key: string) => {
        if (!key) return;
        const list = this.exactMap.get(key);
        if (list) list.push(resolved);
        else this.exactMap.set(key, [resolved]);
      };

      addExact(titleLower);
      addExact(gameIdLower);
      for (const a of aliasesLower) addExact(a);
      for (const exe of executablesLower) addExact(exe);

      return { resolved, titleLower, gameIdLower, aliasesLower, executablesLower };
    });
  }

  public search(query: string, limit = 30): ResolvedPack[] {
    const q = query.trim().toLowerCase();
    if (!q) {
      return this.entries.slice(0, limit).map((e) => e.resolved);
    }

    const exact: ResolvedPack[] = [];
    const seen = new Set<string>();
    const pushUnique = (target: ResolvedPack[], r: ResolvedPack) => {
      if (!seen.has(r.pack.gameId)) {
        seen.add(r.pack.gameId);
        target.push(r);
      }
    };

    const exactHits = this.exactMap.get(q);
    if (exactHits) {
      for (const hit of exactHits) pushUnique(exact, hit);
    }

    const prefix: ResolvedPack[] = [];
    const includes: ResolvedPack[] = [];

    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i]!;
      const { resolved, titleLower, gameIdLower, aliasesLower, executablesLower } = entry;

      if (titleLower.startsWith(q) || gameIdLower.startsWith(q)) {
        pushUnique(prefix, resolved);
        continue;
      }

      let matchedPrefixAlias = false;
      for (let j = 0; j < aliasesLower.length; j++) {
        if (aliasesLower[j]!.startsWith(q)) {
          matchedPrefixAlias = true;
          break;
        }
      }
      if (matchedPrefixAlias) {
        pushUnique(prefix, resolved);
        continue;
      }

      if (titleLower.includes(q) || gameIdLower.includes(q)) {
        pushUnique(includes, resolved);
        continue;
      }

      let matchedInc = false;
      for (let j = 0; j < aliasesLower.length; j++) {
        if (aliasesLower[j]!.includes(q)) {
          matchedInc = true;
          break;
        }
      }
      if (!matchedInc) {
        for (let k = 0; k < executablesLower.length; k++) {
          if (executablesLower[k]!.includes(q)) {
            matchedInc = true;
            break;
          }
        }
      }
      if (matchedInc) pushUnique(includes, resolved);
    }

    return [...exact, ...prefix, ...includes].slice(0, limit);
  }

  public getAllPacks(): GameActivityPack[] {
    return this.entries.map((e) => e.resolved.pack);
  }
}
