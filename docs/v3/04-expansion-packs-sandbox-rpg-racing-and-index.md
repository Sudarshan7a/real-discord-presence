# Phase V3-04: Final 30 Expansion Packs, Alias Search Index & Hot-Reload

## 1. Scope & Non-Goals
- **In Scope:**
  - Author the final **30 Expansion Game Packs** across 4 bundles (completing all **61 flagship late-2026 games**):
    - `packs/expansion/sandbox-social.bundle.json` (**8 games**)
    - `packs/expansion/moba-strategy.bundle.json` (**4 games**)
    - `packs/expansion/rpg-mmo-gacha.bundle.json` (**10 games**)
    - `packs/expansion/crime-racing-sports.bundle.json` (**8 games**)
  - Build a compiled **sub-15ms multi-region alias search index** (English, CN, JP, KR, abbreviations, executables).
  - Add `%APPDATA%/<app>/packs/` hot-reload watcher for user drop-in packs.
  - Add CLI script `scripts/validate-packs.mjs` wired to `pnpm run validate:packs`.
- **Non-Goals:** Do not implement live detector engines yet (Milestone 3).

## 2. Exact File Delta
- **CREATE** `packs/expansion/sandbox-social.bundle.json` — Roblox, Minecraft, Hytale, Terraria, Rust (with server-IP privacy masking), The Sims 4, Stardew Valley, Subnautica 2.
- **CREATE** `packs/expansion/moba-strategy.bundle.json` — League of Legends (`defaultYieldToNative: false` or optional), Dota 2, Slay the Spire II, Geometry Dash.
- **CREATE** `packs/expansion/rpg-mmo-gacha.bundle.json` — Honkai: Star Rail, Arknights: Endfield, World of Warcraft (Retail Midnight 12.2 / Classic / Forever), Path of Exile 2 (1.0), Warframe, ELDEN RING (+ Nightreign), Baldur's Gate III, Cyberpunk 2077, Monster Hunter Wilds, Hollow Knight: Silksong (*Sea of Sorrow*).
- **CREATE** `packs/expansion/crime-racing-sports.bundle.json` — Grand Theft Auto VI (console-only PS5/Xbox, `E_MANUAL_FLOW`, empty `executables`), GTA V / FiveM (`defaultYieldToNative: true` for FiveM), RDR2 / RedM (`defaultYieldToNative: true` for RedM), Rocket League, Forza Horizon 6 (Japan), EA Sports FC 27, War Thunder, BeamNG.drive.
- **CREATE** `src/core/pack-search-index.ts` (<180 LOC) — Normalized prefix + CJK/KR alias index with <15ms query latency across all 61 packs.
- **CREATE** `src/core/user-pack-watcher.ts` (<160 LOC) — Debounced `fs.watch` hot-reloader for `%APPDATA%` user packs.
- **CREATE** `scripts/validate-packs.mjs` (<140 LOC) — Validates all 61 curated packs + 12 universal archetypes against Zod schema and Discord field limits.
- **MODIFY** `package.json` — Add `"validate:packs": "node scripts/validate-packs.mjs"`.
- **CREATE** `tests/v3/all-61-packs.test.ts` — Verifies total count = 61 flagship games + 12 archetypes, unique `gameId`s, regional alias lookups (e.g. `原神`, `鸣潮`, `발로란트`, `STALCRAFT: X` -> `stalzone`), and Rust privacy guard.

## 3. Critical Domain Constraints
- **Grand Theft Auto VI:** Console-only (PS5 / Xbox Series X|S) as of Dec 2026; `executables: []`, `primaryCluster: "E_MANUAL_FLOW"`, manual selection only.
- **Rust Privacy Guard:** Never include raw server IP/port slots in default templates to prevent stream-sniping.
- **Terraria & Elden Ring:** Vanilla online modes strictly use `E_MANUAL_FLOW` (reject ClrMD memory readers and EAC-breaking DLLs).

## 4. Verification Gate
```bash
pnpm run validate:packs && pnpm typecheck && pnpm test tests/v3/all-61-packs.test.ts
```
