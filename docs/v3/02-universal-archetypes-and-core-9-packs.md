# Phase V3-02: 12 Universal Genre Archetypes & 9 Core Flagship Packs

## 1. Scope & Non-Goals
- **In Scope:**
  - Author all **12 Universal Genre Archetypes** mapped to Discord/IGDB genre tags so the 19,000+ Discord detectable game catalog receives instant composable templates.
  - Author deep, late-2026 verified `.pack.json` dossiers for all **9 Core Flagship Games** with complete activities, modifier slots, Social Value Pillars, realistic session flows, executables, native RPC yield defaults, and anti-cheat metadata.
- **Non-Goals:** Do not author the 52 expansion packs yet (Phases V3-03 and V3-04).

## 2. Exact File Delta
- **CREATE** `packs/archetypes/universal-archetypes.json` — All 12 Universal Genre Archetypes.
- **CREATE** `packs/core/genshin-impact.pack.json`
- **CREATE** `packs/core/wuthering-waves.pack.json`
- **CREATE** `packs/core/where-winds-meet.pack.json`
- **CREATE** `packs/core/zenless-zone-zero.pack.json`
- **CREATE** `packs/core/fortnite.pack.json`
- **CREATE** `packs/core/marathon.pack.json`
- **CREATE** `packs/core/stalzone.pack.json`
- **CREATE** `packs/core/petit-planet.pack.json`
- **CREATE** `packs/core/valorant.pack.json`
- **CREATE** `tests/v3/core-packs.test.ts` — Automated Zod validation + slot permutation length verification (2–128 chars) for all 12 archetypes and 9 core packs.

## 3. 12 Universal Genre Archetypes (`packs/archetypes/universal-archetypes.json`)
1. **Gacha / Open-World ARPG** (Max Party 4, SDT 2): Endgame Reset, Story Quest, Daily Stamina, Boss Co-op, Exploration.
2. **Tactical FPS** (Max Party 5, SDT 2): Ranked, Unrated, Warmup/DM, Custom Scrim, Lobby.
3. **Extraction Shooter** (Max Party 3–4, SDT 2): High-Stakes Raid, Standard Run, PvE/Scav, Stash/Hideout.
4. **Battle Royale** (Max Party 4, SDT 2): Ranked, Casual, Respawn/Blitz, Creative/Custom.
5. **MMORPG** (Max Party 5–20, SDT 2): Raid, Mythic/Dungeon, PvP/GvG, Questing, Crafting/Hub.
6. **Souls-like / Action Boss** (Max Party 1–3, SDT 2): Boss Progression, Exploration, Co-op Summon, PvP/Invasion, Challenge Run.
7. **Survival / Sandbox / Voxel** (Max Party 4–16, SDT 2): Survival World, Hardcore, Modded SMP, Creative Build, PvP Wipe.
8. **MOBA** (Max Party 5, SDT 2): Ranked, Unranked, ARAM/Brawl, Tournament/Clash, Draft.
9. **Cozy / Life Sim** (Max Party 1–8, SDT 1): Decorating/Building, Farming, Fishing/Critters, Social Hub, Hosting.
10. **Racing / Vehicle Sim** (Max Party 1–12, SDT 2): Online Ranked, Freeroam/Meet, Time Trial/Drift, Tuning/Livery.
11. **Sports** (Max Party 1–11, SDT 2): Ultimate Team/Ranked, Pro Clubs/Co-op, Career/Franchise, Quick Match.
12. **Fighting & Single-Player Story** (Max Party 1–2, SDT 2): Ranked Sets/Training Lab; Main Chapter/Side Quests/100% Hunt/Photo Mode.

## 4. Verified Late-2026 Details for the 9 Core Flagship Packs
1. **Genshin Impact (`762434991303950386`, `GenshinImpact.exe` / `YuanShen.exe`, Cluster D, `HoYoKProtect`):**
   - v7.2 (*Hour of Ruin*, Snezhnaya: *Novokitezhgrad*, *Wingspan Peak*).
   - Activities: *Stygian Onslaught* (I–VI; `soloRequiredOptions: ["Fearless V", "Dire VI"]`; bosses *Wavebinder*, *Emperor of Fire and Iron*, *Radiant Moongecko*), *Imaginarium Theater* (*Visionary 10-Act*, *Lunar Mode 12-Act*, *Envisaged Echoes*), *Spiral Abyss* (F9–12), *Valiant Chronicles*, *Miliastra Wonderland* (UGC, up to 20p lobby), *Teyvat Exploration* (8 nations incl. Nod-Krai & Snezhnaya), *Genius Invokation TCG*, *Serenitea Pot*.
2. **Wuthering Waves (`1247227126416146462`, `Client-Win64-Shipping.exe`, Cluster D, `ACE`):**
   - v3.8 / v4.0 (*New Federation*, *Strider Mechsuit*).
   - Activities: *Endstate Matrix* (*Stability Accords* / *Singularity Expansion*), *Tower of Adversity* (36 Crests), *Whimpering Wastes* (*Respawning Waters: Torrents*), *Tactical Hologram* (4 systems), *Fantasies of the Thousand Gateways*, *Solaris-3 Exploration* (up to 3p).
3. **Where Winds Meet (`1437509662303059998`, `wwm.exe`, Cluster D):**
   - Lv.100 content tier.
   - Activities: *Hero's Realm* (10p raids: *Horizon's Chart*, *Liminal Ascension*, *Zheng E & Snowplum Requiem*), *Sword Trial* (5p: *Rouge & Rite*, *Compass & Chime*), *Martial Path Domain*, *Abyss No-Hit Trials*, *Guild War 30v30*, *1v1 Arena*, *Transdust Ruins*, *Perception Forest*, *Jianghu Tactics*, *Solo/Jianghu World* (*Qinghe*, *Kaifeng*, *Hexi*).
4. **Zenless Zone Zero (`1257819671114289184`, `ZenlessZoneZero.exe`, Cluster D, `HoYoKProtect`):**
   - v3.4 (*The Finality of the Day*, *ZZZ x HSR* crossover).
   - Activities: *Deadly Assault* (*Trial* / *Adversity Mode*), *Shiyu Defense* (*Critical Node 1F–4F* & *5F 3-Team*), *Threshold Simulation* (*Myriad Endgame* 4–5 teams), *Hollow Zero: Lost Void* (5 sub-modes; omit discontinued weekly TV-mode *Withered Domain*), *Simulated Battle Trial*, *New Eridu Quality Time*.
5. **Fortnite (`1402418703554842694`, `FortniteClient-Win64-Shipping.exe`, Cluster D, `defaultYieldToNative: true`, `EAC`):**
   - *Fortnite Infinite* (Chapter 8 Season 1, v44.00, *Barrier Bay* map, *Infinite Runs*, *Battle Royale First-Person Zero Build LTM*).
   - **STRICT EXCLUSION:** Do NOT include permanently retired modes (*Ballistic*, *Festival Battle Stage*, *Rocket Racing*). Include *Save the World (F2P)*, *Reload*, *Blitz Royale*, *Fortnite OG*, *LEGO Odyssey/Brick Life*, *Festival Main/Jam Stage*, *UEFN Discover*.
6. **Marathon (`1451409609632911453`, `Marathon.exe`, Cluster D, `BattlEye`):**
   - *Symbiosis* update (Dec 2026).
   - Activities: *Ranked Extraction* (*Low Stakes* / *Ranked+ High Stakes*, *Bronze 3 -> Pinnacle 1* Holotags), *Cryo Archive*, *Standard Extraction* (*Perimeter · Sporefall*, *Dire Marsh*, *Night Marsh*, *Outpost*, *Rook* scav runs), *PvE Expedition* (3-run series + Challenge Run), *Deathmatch 3v3 Beta*, Runner Shells (*Bishop*, *Assassin*, *Destroyer*, *Recon*, *Rook*, *Sentinel*, *Thief*, *Triage*, *Vandal*).
7. **STALZONE (`1124351909235539978`, `stalcraftw.exe` / `stalcraft.exe`, Cluster D, `EXENS / EAC`):**
   - Official rebrand of *STALCRAFT: X* (retains legacy executables).
   - Activities: *Subdivision Battles (Clan Wars)*, *North Extraction Zones* (*Forge-11*, *Stillwaters*, *Labyrinth*, *Lyubech-3*, *Black Detour*, *Reflection*), *Session Battles* (*GOST-17*, Platinum/Ice Leagues), *Operations*, *Emissions & Outposts*, *Hideout*.
8. **Petit Planet (`1555078804370890823`, `PetitPlanet.exe`, Cluster E — Manual/Flow):**
   - v1.0 (*Season of Snowfall*, Dec 2026).
   - Activities: *Galactic Bazaar* (*Cafe Untamed*, *Beat Boogie*, *Cooking Challenge*, *Pitch & Profit*), *Home Planet* (*Hexia* / *Taffeh* terraforming, up to 8p visits), *Starsea Voyage* (*Snowberry Islet*), *Daily Planet Life* (139 Fish / 131 Bug / 166 Recipe Codex).
9. **VALORANT (`700136079562375258`, `VALORANT-Win64-Shipping.exe`, Cluster D, `defaultYieldToNative: true`, `Riot Vanguard`):**
   - Season V26 Act 6 · Patch 13.11 (Agent *Hush*, Map *Summit*).
   - Active 7-map pool: *Abyss*, *Bind*, *Corrode*, *Haven*, *Lotus*, *Summit*, *Sunset*.
   - Activities: *Competitive* (Rank + Map Rating 0–500 / C–S), *Premier*, *Skirmish / Skirmish: Ascension* (*Skirmish A/B/C*), *Unrated*, *Swiftplay*, *Gauntlet: Glitched*, *Deathmatch / TDM / Spike Rush / Escalation*, *The Range / Replay Bookmarks*.
   - **STRICT EXCLUSION:** Exclude unavailable modes (*Replication*, *Snowball Fight*, *All Random One Site*, *Knockout*).

## 5. Verification Gate
```bash
pnpm typecheck && pnpm test tests/v3/core-packs.test.ts
```
