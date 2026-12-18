# Phase V4-05: Flagship Deep Intelligence — VALORANT & Gacha Endgame (5 Titles)

## 1. Objective & Scope
Ship deep, showcase-grade V4 dossiers and emblem/OCR calibration profiles for the **5 Flagship Titles**:
1. **VALORANT** (`C1` Riot Lockfile + `C4` 10-Card Loading-Screen Rank Emblem Matcher)
2. **Genshin Impact** (`C4` Vision FSM + `C6` optional Enka/Akasha showcase enrichment)
3. **Wuthering Waves** (`C4` Vision FSM + `C2` non-locking UE4/UE5 log signals)
4. **Zenless Zone Zero** (`C4` Vision FSM)
5. **Honkai: Star Rail v4.7+** (`C4` Vision FSM)

## 2. Flagship Dossier Specifications

### 2.1 VALORANT (`dossiers/flagship/valorant.json`)
- **Channels:** `C1` (Riot Lockfile local presence decoding: queue ID, map, round score, party size, session loop state) + `C4` (loading screen 10-card rank emblem probe).
- **10-Card Ascendant / Immortal / Radiant Lobby Detection:**
  - Triggered ONLY when `C1` reports `sessionLoopState === 'INGAME'` transition or loading anchor fires.
  - Captures the 10 player card rank badge ROIs via 16x16 HSV+dHash matching against `assets/emblems/valorant_ranks_v2/`.
  - Computes `lobbyTierSummary` (e.g., `Immortal 2–3 Lobby`, `Ascendant / Immortal Lobby`, `Radiant Lobby`).
- **Prestige Gate:**
  - `>= Ascendant 1` (personal or verified lobby median): publish full prestige line (e.g., `Competitive · Ascent (8-6) | Immortal 2 Lobby`).
  - `< Ascendant 1`: suppress rank tier completely; publish clean tactical line (`Competitive · Ascent · 8-6`).
- **Anti-Cheat Guarantee:** Zero memory reads, zero packet sniffing; Vanguard-safe read-only lockfile + WGC capture only.

### 2.2 Genshin Impact (`dossiers/flagship/genshin-impact.json`)
- **Channels:** `C4` Vision FSM + optional `C6` showcase UID lookup.
- **Tracked Endgame Modes:**
  - **Spiral Abyss** (`Floor 12-1`, `Floor 12-2`, `Floor 12-3` + Chamber timer / star status)
  - **Imaginarium Theater** (`Visionary Mode · Act 1–10`, `Lunar Arcana` / Boss Acts)
  - **Stygian Onslaught** (Endgame difficulty tiers / Boss phase detection via HSV header OCR + boss bar anchor)
  - **World Quests / Archon Quests** (clean non-spoiler region/quest context)
- **Prestige Gate:** Promote Floor 12, Visionary Mode, and Stygian Onslaught high-tier challenges; keep daily commissions/resin domains minimal.

### 2.3 Wuthering Waves (`dossiers/flagship/wuthering-waves.json`)
- **Channels:** `C4` Vision FSM + `C2` non-locking client log hints (safe zone/map load transitions where exposed).
- **Tracked Endgame Modes:**
  - **Tower of Adversity** (`Hazard Zone` / `Overdrive Zone` · Floor & Crest count)
  - **Whimpering Wastes** (Infinite Torrents / Respawning Waters score tiers)
  - **Tactical Hologram: Calamity** (`Difficulty VI` boss name OCR)

### 2.4 Zenless Zone Zero (`dossiers/flagship/zenless-zone-zero.json`)
- **Channels:** `C4` Vision FSM.
- **Tracked Endgame Modes:**
  - **Shiyu Defense** (`Critical Node · Frontier 5–7`, S-Rank timer)
  - **Deadly Assault** (3-Boss cumulative score / `9★` push)
  - **Simulated Battle Trial: The Tower** (`Floor 25+` / `Floor 50+` / `Floor 100+` endless climb)
  - **Hollow Zero: Lost Void** (`Ether Activity 8–12+`)

### 2.5 Honkai: Star Rail v4.7+ (`dossiers/flagship/honkai-star-rail.json`)
- **Channels:** `C4` Vision FSM.
- **Tracked Endgame Modes:**
  - **Memory of Chaos** (`Stage 12` · Cycle counter / 0-Cycle chase)
  - **Pure Fiction** (`Stage 4` · Score `60,000+` / `80,000`)
  - **Apocalyptic Shadow** (`Difficulty 4` · Boss name & Action Value score)
  - **Divergent Universe** (`Threshold Protocol 6–8` / highest v4.7+ endgame protocol)

## 3. Replay Fixtures & Verification Gate
Add synthetic/captured offline replay fixtures under `tests/fixtures/replays/flagship/` for all 5 titles (covering both Prestige-promoted and Prestige-suppressed scenarios).
```powershell
pnpm run compile:dossiers
pnpm run audit:safety
pnpm test tests/v4/flagship-replays.test.ts
```
