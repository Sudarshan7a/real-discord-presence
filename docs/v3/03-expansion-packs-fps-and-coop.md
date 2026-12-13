# Phase V3-03: Expansion Packs — Competitive FPS & Co-op/Extraction (22 Games)

## 1. Scope & Non-Goals
- **In Scope:**
  - Add lazy-loaded category bundle support to `PackRegistry`.
  - Author **22 Expansion Game Packs** across two category bundles:
    - `packs/expansion/fps-shooters.bundle.json` (**11 games**)
    - `packs/expansion/extraction-coop.bundle.json` (**11 games**)
  - Every pack must include late-2026 verified modes, composable slots, Social Value Pillars, `statusDisplayType: 2` defaults, anti-cheat metadata, and `defaultYieldToNative: true` where native Social SDKs exist.
- **Non-Goals:** Do not author the remaining 30 expansion packs (Phase V3-04) or runtime detectors (Milestone 3).

## 2. Exact File Delta
- **MODIFY** `src/core/pack-registry.ts` — Add lazy bundle loading (`loadCategoryBundle(categoryId)`).
- **CREATE** `packs/expansion/fps-shooters.bundle.json` — 11 Competitive FPS & Hero Shooter packs.
- **CREATE** `packs/expansion/extraction-coop.bundle.json` — 11 Extraction, Co-op Chaos & Viral Party packs.
- **CREATE** `tests/v3/expansion-batch1.test.ts` — Automated Zod schema, native-yield, and slot-length tests for all 22 games.

## 3. Exact Game Roster & Required Late-2026 Details
### Bundle A: Competitive FPS & Hero Shooters (11 Games)
1. **Counter-Strike 2** (`A_LOCAL_API`): Premier (Rating, Map, Score), Competitive, Wingman, FACEIT, Deathmatch.
2. **Overwatch** (`D_PASSIVE_OCR`, rebranded from OW2 Feb 2026): Competitive 5v5, 6v6 Role/Open Queue, Stadium (Rounds 1–7), Quick Play, Custom.
3. **Marvel Rivals** (`D_PASSIVE_OCR`, `defaultYieldToNative: true`, NetEase Game Security): Competitive, Quick Match, PvE Zombie Mode, Tournament, Practice Range.
4. **Rainbow Six Siege** (`D_PASSIVE_OCR`, Siege X, BattlEye): Ranked 5v5, Dual Front 6v6, Standard, Arcade, Custom Scrim.
5. **Apex Legends** (`D_PASSIVE_OCR`, kernel AC): Ranked BR, Battle Royale, Mixtape (TDM/Control/Gun Run), Wildcard, Firing Range.
6. **Call of Duty** (`D_PASSIVE_OCR`, MW4 / Warzone / BO7, kernel AC): MW4 DMZ, Warzone Resurgence, MW4 MP, MW4 Campaign, BO7 Zombies.
7. **Battlefield 6** (`D_PASSIVE_OCR`, `defaultYieldToNative: true`, EA Javelin AC): All-Out Warfare (Conquest/Breakthrough), REDSEC Rapid Royale, Portal, Squad Deathmatch.
8. **PUBG: BATTLEGROUNDS** (`D_PASSIVE_OCR`, BattlEye): Ranked Squads, Normal BR (Erangel/Miramar/Rondo), Arcade, Training.
9. **Deadlock** (`D_PASSIVE_OCR`, Valve Closed Beta S2): Ranked (Obscurus..Eternus I–VI), Standard, Street Brawl, Hideout/Sandbox.
10. **Escape from Tarkov** (`B_LOG_TAIL`, 1.0, BattlEye — strictly read-only logs): PvP Raid, PvE Zone, EFT: Arena, Hideout/Flea, Stash Tetris.
11. **WARDOGS** (`D_PASSIVE_OCR`, Elytra kernel AC): All-Out Warfare 100p, Armor/Artillery, FOB Fortification, Squad Logistics.

### Bundle B: Extraction, Co-op Chaos & Viral Party Hits (11 Games)
1. **ARC Raiders** (`D_PASSIVE_OCR`, `defaultYieldToNative: true`, 6-layer EAC): Surface Raid, Pendola Pass (Ballistic Gondola), Raider Hatch Overtime, PvE Co-op, Speranza Base.
2. **HELLDIVERS 2** (`D_PASSIVE_OCR`, Update 8.0, EAC): Galactic War (Terminids/Automatons/Illuminate, Diff 1–10), Major Order, Super Helldive D10, Super Destroyer.
3. **R.E.P.O.** (`B_LOG_TAIL`, Unity `Player.log`): Extraction Level, Service Station Shop, Arena Race, Solo Hardcore, Lobby (6p).
4. **PEAK** (`B_LOG_TAIL`, Unity `Player.log`): Climbing (Tropics/Alpine/Caldera/Gloom/The Citadel), Secret Ending (Nadir · 4 Gems), Ascent Challenge, Base Camp.
5. **Phasmophobia** (`B_LOG_TAIL`, Unity `Player.log`): Investigation (Map, Amateur..Insanity/Custom), Weekly Challenge, Apocalypse III Gold, Lobby.
6. **Dead by Daylight** (`D_PASSIVE_OCR`, kernel AC): Survivor Trial, Killer Trial, 2v8/Event Mode, Custom Match, Bloodweb.
7. **Among Us** (`B_LOG_TAIL`, Unity `Player.log`): Classic (Skeld/Polus/Airship/Fungle), Hide n Seek, Modded Lobby, Waiting for Lobby.
8. **Lethal Company** (`B_LOG_TAIL`, Unity `Player.log`): Moon Quota Run, Orbiting Company Building, Modded Pack, High-Quota Push.
9. **Ready or Not** (`B_LOG_TAIL`, UE `Saved\Logs`): Commander/Co-op Mission, Ironman Mode, Non-Lethal Clear, HQ Briefing.
10. **MECCHA CHAMELEON** (`E_MANUAL_FLOW`): Infection, Double, Reverse Chicken Race, Team Battle, Workshop Custom Map.
11. **ROB RUN** (`D_PASSIVE_OCR`, EAC + TPM 2.0/Secure Boot): City Heist (Mixed/Solo), Bank Robbery/Clan Raid, Cop Patrol, Hideout Base Defense, Seasoned Server.

## 4. Verification Gate
```bash
pnpm typecheck && pnpm test tests/v3/expansion-batch1.test.ts
```
