# Phase V4-08: MMOs, Sandbox, Fighting, Sim-Racing & High-Skill Indies Batch (23 Games)

## 1. Objective & Scope
Complete the **63-game V4 catalog** (`5 flagship + 20 competitive + 15 arpg/extraction + 23 mmo/sandbox/fighting/sim/indie = 63`) by authoring the final 23 dossiers (`dossiers/mmo-sim-indie/`), integrating `official_shm.rs` for Sim-Racing and Guild Wars 2 (`MumbleLink`).

## 2. Batch Manifest (23 Titles)

### MMOs & Looter-Shooters (7)
| # | Pack ID | Title | Primary Channels | Prestige Gate |
|---|---|---|---|---|
| 1 | `world-of-warcraft` | World of Warcraft | `C2` (`WoWCombatLog`) + `C5` + `C6` (Raider.IO) | Mythic Raid Bosses, `M+ 12+`, Gladiator Arena |
| 2 | `final-fantasy-xiv` | Final Fantasy XIV | `C4` (Duty Banner OCR) + `C5` | Ultimate Raids (DSR/TOP/FRU), Savage Tier Floor 4 |
| 3 | `guild-wars-2` | Guild Wars 2 | `C1` (`MumbleLink` official SHM) | Raid Challenge Modes, Fractal CM 98–100, WvW |
| 4 | `destiny-2` | Destiny 2 | `C6` (Bungie Public Activity API) + `C4` | Master/Contest Raids, Grandmaster Nightfalls, Trials Flawless |
| 5 | `warframe` | Warframe | `C2` (`EE.log` read-only) + `C4` | Steel Path Level Cap, Elite Deep Archimedea |
| 6 | `where-winds-meet` | Where Winds Meet | `C4` (Vision FSM: Boss / Sect / Raid OCR) | Endgame World Bosses, Hero's Realm / High-Tier Trials |
| 7 | `petit-planet` | Petit Planet | `C4` (Vision FSM: Biome / Co-op Visit OCR) | Co-op Starry Island / Showcase Builds |

### Sandbox & Open-World (4)
| # | Pack ID | Title | Primary Channels | Prestige Gate |
|---|---|---|---|---|
| 8 | `minecraft` | Minecraft (Java / Bedrock) | `C2` (`latest.log`) + `C5` (Fabric/Forge bridge) | Hardcore Day `100+`, Speedrun Splits, Technical Modpacks |
| 9 | `roblox` | Roblox | `C2` (Roblox Client log place-ID parser) | Verified High-Skill Experience / Competitive Mode |
| 10 | `cyberpunk-2077` | Cyberpunk 2077 | `C3` (Save metadata) + `C4` (District/Combat OCR) | Very Hard / Don't Fear The Reaper / Dogtown Bosses |
| 11 | `gta-v-fivem` | GTA V / FiveM | `C2` (`CitizenFX_log`) + `C4` | Verified Server / Heist / Competitive Racing |

### Fighting Games (4)
| # | Pack ID | Title | Primary Channels | Prestige Gate |
|---|---|---|---|---|
| 12 | `street-fighter-6` | Street Fighter 6 | `C4` (MR / Master Emblem OCR) | `Master` (`1600+` / `1800+` / `2000+` Legend MR) |
| 13 | `tekken-8` | Tekken 8 | `C4` (Rank Plate OCR) | `Tekken King+` / `Tekken God Supreme` / `God of Destruction` |
| 14 | `guilty-gear-strive` | Guilty Gear -Strive- | `C4` (Celestial Badge / Match HUD) | `Celestial Floor` / Aura |
| 15 | `2xko` | 2XKO | `C1` (Riot Lockfile) + `C4` (Rank Emblem) | Top-Tier Ranked / Challenger Lobby |

### Sim-Racing (`official_shm.rs` & Loopback UDP) (4)
| # | Pack ID | Title | Primary Channels | Prestige Gate |
|---|---|---|---|---|
| 16 | `iracing` | iRacing | `C1` (`Local\IRSDKMemMapFileName` official SHM) | `3000+` iRating / Top Split Official Race |
| 17 | `assetto-corsa-competizione` | Assetto Corsa Competizione | `C1` (`acpmf_*` official SHM) | LFM Split 1 / Sub-Alien Track Lap Times |
| 18 | `f1-25` | F1 25 / F1 26 | `C1` (`127.0.0.1` UDP Telemetry) | Ranked Elite / League Race (Lap / Position / Gap) |
| 19 | `forza-motorsport` | Forza Motorsport | `C1` (`127.0.0.1` Data Out UDP) | Featured Multiplayer S-Safety / `4800+` Skill Rating |

### High-Skill Indies & Rhythm (4)
| # | Pack ID | Title | Primary Channels | Prestige Gate |
|---|---|---|---|---|
| 20 | `osu` | osu! (Lazer / Stable) | `C6` (Public User/Score API) + `C4` (Beatmap/PP OCR) | `7★+` FC Chases / Top-10k Rank / High-PP Plays |
| 21 | `hollow-knight-silksong` | Hollow Knight / Silksong | `C3` (Save mtime) + `C4` (Pantheon / Boss OCR) | Pantheon 5 (All Bindings), Steel Soul, Radiant Bosses |
| 22 | `celeste` | Celeste | `C3` (Save XML read-only) + `C4` | Farewell Golden, Strawberry Jam Grandmaster Lobby |
| 23 | `balatro` | Balatro | `C4` (Ante / Blind / Stake OCR) | Gold Stake Ante `8+` / Endless `e`-Score (`naneinf` chase) |

## 3. Verification Gate
```powershell
pnpm run compile:dossiers
pnpm run validate:packs
pnpm run audit:safety
pnpm test tests/v4/batch-mmo-sim-indie-replays.test.ts
```
**Acceptance Criteria:** Compiled catalog reports exactly `63` validated V4 dossiers with zero schema errors or banned API usage.
