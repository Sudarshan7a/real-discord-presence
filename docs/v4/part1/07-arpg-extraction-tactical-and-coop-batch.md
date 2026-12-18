# Phase V4-07: ARPGs, Boss-Rush, Extraction, Tactical & High-Stakes Co-op Batch (15 Games)

## 1. Objective & Scope
Author and validate **15 ARPG, Extraction, Soulslike, and Tactical Co-op dossiers** (`dossiers/arpg-extraction/`), prioritizing boss encounters, high-tier dungeon/extraction runs, and hardcore/no-hit milestones via `C2`, `C3`, `C4`, and `C5`.

## 2. Batch Manifest (15 Titles)
| # | Pack ID | Title | Primary Channels | Endgame / High-Stakes Prestige Gate |
|---|---|---|---|---|
| 1 | `path-of-exile-2` | Path of Exile 2 | `C2` (`Client.txt` non-locking FSM) | T15–T16 Corrupted Maps, Pinnacle Bosses (Arbiter, Xesht, Olroth), Hardcore |
| 2 | `path-of-exile` | Path of Exile | `C2` (`Client.txt` FSM) | Uber Pinnacle Bosses, T17 Maps, Delve `600+`, Hardcore SSF |
| 3 | `diablo-4` | Diablo IV | `C4` (Pit Tier / Torment IV Boss OCR) | Pit Tier `100+`, Torment IV Uber Bosses, Hardcore |
| 4 | `last-epoch` | Last Epoch | `C2` (`Player.log`) + `C4` (Corruption OCR) | Monolith Corruption `500+`, Aberroth Pinnacle |
| 5 | `elden-ring` | Elden Ring (+ Nightreign / SotE) | `C3` (Save mtime) + `C4` (Boss Bar OCR) | Endgame Remembrance / DLC Pinnacle Bosses (Malenia, Promised Consort, Nightlords) |
| 6 | `black-myth-wukong` | Black Myth: Wukong | `C4` (Boss Banner OCR / Gauntlet) | Great Sage's Broken Shell, Erlang Shen, Gauntlet of Legends |
| 7 | `sekiro` | Sekiro: Shadows Die Twice | `C4` (Boss Banner + Bell/Charmless Icons) | Charmless + Demon Bell, Mortal Journey Gauntlet |
| 8 | `monster-hunter-wilds` | Monster Hunter Wilds | `C4` (Quest Target / Crown / HR OCR) | Tempered Apex / Arch-Tempered / Endgame Elder Hunts |
| 9 | `escape-from-tarkov` | Escape from Tarkov | `C2` (Non-locking session logs) + `C4` (Map/Timer) | Labs, Lighthouse, Streets of Tarkov High-Risk Raid, Kappa Push |
| 10 | `marathon` | Marathon | `C4` (Runner Extraction HUD / Zone OCR) | High-Threat Extraction Zones, Ranked/Pinnacle Contracts |
| 11 | `stalzone` | STALZONE / STALCRAFT: X | `C4` (Zone / North Territory / Session HUD) | Northern High-Threat Zones, Clan Wars, Endgame Artifacts |
| 12 | `arena-breakout-infinite` | Arena Breakout: Infinite | `C4` (Forbidden Zone / Raid Value OCR) | Forbidden Zone Raids, Legend Rank |
| 13 | `delta-force` | Delta Force (Operations / Warfare) | `C4` (Hazard Ops Map / Rank Emblem) | Hard/Classified Operations, Pinnacle Rank |
| 14 | `helldivers-2` | Helldivers 2 | `C4` (Difficulty / Planet / Mission OCR) | Super Helldive (Difficulty 10) Operations |
| 15 | `deep-rock-galactic` | Deep Rock Galactic | `C4` (Hazard / Deep Dive OCR) + `C5` | Hazard 5+ / Elite Deep Dive (Stage 1–3) |

## 3. Channel Safety Specifics
- **Path of Exile 1 & 2 (`Client.txt`):** Open strictly `'r'`, tail from end-of-file on attach so multi-hundred-MB historical logs do not trigger false boss transitions.
- **Tarkov / Extraction Titles:** Zero memory reads, zero network packet inspection (strictly BattlEye/anti-cheat safe); rely solely on read-only local log cues and passive WGC HUD OCR.
- **Soulslikes (`elden-ring`, `sekiro`, `black-myth-wukong`):** Trigger burst OCR only when the bottom-center boss health-bar HSV anchor (`crimson_bar`) activates for `>= 2` frames, preventing false triggers during normal exploration.

## 4. Verification Gate
```powershell
pnpm run compile:dossiers
pnpm run audit:safety
pnpm test tests/v4/batch-arpg-extraction-replays.test.ts
```
