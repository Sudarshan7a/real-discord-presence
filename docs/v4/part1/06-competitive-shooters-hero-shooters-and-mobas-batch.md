# Phase V4-06: Competitive Shooters, Hero Shooters, MOBAs & Strategy Batch (20 Games)

## 1. Objective & Scope
Author and validate **20 competitive dossiers** split into Sub-Batch A (`C1` Loopback + Fusion flagships) and Sub-Batch B (`C4`/`C2`/`C3`/`C6` ladder titles), all enforcing strict high-elo Prestige Gates.

## 2. Sub-Batch A: 6 `C1` Loopback + Fusion Flagships (`dossiers/competitive/`)
| # | Pack ID | Title | Primary Channels | High-Elo Prestige Gate |
|---|---|---|---|---|
| 1 | `counter-strike-2` | Counter-Strike 2 | `C1` (Valve GSI) + `C6` (FACEIT Elo) | Premier `20,000+` or FACEIT `Level 9–10` |
| 2 | `dota-2` | Dota 2 | `C1` (Valve GSI) + `C6` (OpenDota/Immortal) | `Immortal` / Top `5000` Leaderboard |
| 3 | `league-of-legends` | League of Legends | `C1` (LCU Lockfile + Live Client `:2999`) | `Master+` / `Grandmaster` / `Challenger` |
| 4 | `teamfight-tactics` | Teamfight Tactics | `C1` (LCU Lockfile) + `C4` (Stage OCR) | `Master+` / `Challenger` · Stage `5+` Top 4 |
| 5 | `starcraft-2` | StarCraft II | `C1` (Local Client `:6119`) + `C3` (`.SC2Replay`) | `Master 1` / `Grandmaster` MMR |
| 6 | `overwatch-2` | Overwatch 2 | `C4` (Vision FSM + Rank Emblem) + `C2` | `Master 1+` / `Grandmaster` / `Champion` / `Top 500` |

## 3. Sub-Batch B: 14 `C4`/`C2`/`C3`/`C6` Competitive Ladder Titles (`dossiers/competitive/`)
| # | Pack ID | Title | Primary Channels | High-Elo Prestige Gate |
|---|---|---|---|---|
| 7 | `apex-legends` | Apex Legends | `C4` (HUD/Kill-feed/Rank Emblem) + `C6` | `Master` / `Apex Predator` |
| 8 | `fortnite` | Fortnite | `C4` (Storm/Alive/Ranked Emblem) + `C2` | `Unreal` / `Champion` / Tournament Cash Cup |
| 9 | `marvel-rivals` | Marvel Rivals | `C4` (Scoreboard/Rank Emblem) | `Celestial+` / `Eternity` / `One Above All` |
| 10 | `deadlock` | Deadlock | `C4` (Match HUD/Rank Badge) + `C2` | `Phantom+` / `Ascendant` / `Eternus` |
| 11 | `rainbow-six-siege` | Rainbow Six Siege | `C4` (Round HUD/Rank Emblem) + `C3` | `Diamond+` / `Champion` |
| 12 | `rocket-league` | Rocket League | `C3` (`.replay`) + `C4` (Scoreboard) + `C5` (BakkesMod bridge opt-in) | `Grand Champion+` / `Supersonic Legend` |
| 13 | `the-finals` | The Finals | `C4` (Cashout/Tournament Round/Rank Emblem) | `Diamond+` / `Ruby` Final Round |
| 14 | `call-of-duty-warzone` | Call of Duty: Warzone / BO6 Ranked | `C4` (Ranked Emblem / Placement HUD) | `Crimson+` / `Iridescent` / `Top 250` |
| 15 | `pubg-battlegrounds` | PUBG: Battlegrounds | `C4` (Alive/Phase HUD) + `C6` | `Master` Ranked / Top 10 Endgame Circle |
| 16 | `fragpunk` | FragPunk | `C4` (Shard Card / Round HUD / Rank) | `Master+` / `Punkmaster` |
| 17 | `hearthstone` | Hearthstone | `C2` (`Power.log` non-locking FSM) | `Legend` (Top `1000` rank OCR) |
| 18 | `magic-arena` | MTG Arena | `C2` (`Player.log` JSON FSM) | `Mythic` (`#1–#1200` numbered rank) |
| 19 | `age-of-empires-4` | Age of Empires IV | `C3` (Replay watcher) + `C6` (`aoe4world`) | `Conqueror I–III` |
| 20 | `chess-desktop` | Chess (Lichess / Chess.com Desktop) | `C6` (Public Live Game API) | `2200+` Blitz/Rapid/Bullet or Titled Arena |

## 4. Implementation Rules
- Each dossier includes offline `reaNotes`, normalized `16:9` ROIs, emblem set references (where `C4` applies), and at least 2 replay fixtures (`high_elo_pass.json`, `mid_elo_suppressed.json`).
- Valve GSI config templates (`gamestate_integration_gpe.cfg`) are generated strictly on user opt-in via Calibration Studio—never written silently without consent.

## 5. Verification Gate
```powershell
pnpm run compile:dossiers
pnpm run audit:safety
pnpm test tests/v4/batch-competitive-replays.test.ts
```
**Acceptance Criteria:** All 20 dossiers compile with zero warnings, and all 40+ replay scenarios pass Prestige Gate assertions.
