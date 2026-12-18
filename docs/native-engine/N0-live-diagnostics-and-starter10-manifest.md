# Phase N0: Live Environment Diagnostics & 10-Game Starter Manifest

## 1. Objective & Scope
Before writing drivers or binaries, inspect the live Windows + Discord Desktop environment and lock in a deterministic **10-Game Starter Manifest** covering every 2026 Discord detection archetype (direct Win32, multi-folder Win32, deep Unreal shipping paths, Steam-linked titles, empty-`executables[]` 2026 titles, and kernel anti-cheat guarded titles).

## 2. Target Files & LOC Budgets
- `src/shared/starter10-manifest.ts` (< 220 LOC) — Zod-validated manifest for the 10 curated starter games with expected archetype tags and fallback metadata
- `scripts/diagnose-native-detection.mjs` (< 260 LOC) — Read-only diagnostic CLI wired to `"diag:native": "node scripts/diagnose-native-detection.mjs"` in `package.json`
- `tests/native/starter10-manifest.test.ts` (< 140 LOC) — Validates uniqueness, numeric Discord App IDs, archetype coverage, and exclusion rules

## 3. Curated 10-Game Starter Manifest (`src/shared/starter10-manifest.ts`)
| # | Pack ID | Game | Archetype | What It Proves |
|---|---|---|---|---|
| 1 | `genshin-impact` | Genshin Impact | `multi_folder_win32` | Relative parent folder staging (`genshin impact game/genshinimpact.exe`) |
| 2 | `zenless-zone-zero` | Zenless Zone Zero | `direct_win32` | Direct Win32 executable matching |
| 3 | `wuthering-waves` | Wuthering Waves | `deep_unreal_win32` | 3-level nested folder (`client/binaries/win64/client-win64-shipping.exe`) |
| 4 | `honkai-star-rail` | Honkai: Star Rail | `direct_win32` | Fast HoYoverse switching with zero leftover processes |
| 5 | `rocket-league` | Rocket League | `classic_verified_win32` | Baseline verified Win32 match (`356877880938070016`) |
| 6 | `cyberpunk-2077` | Cyberpunk 2077 | `subfolder_win32` | Single-player subfolder (`bin/x64/Cyberpunk2077.exe`) + `"Last played"` commit |
| 7 | `fortnite` | Fortnite | `deep_unreal_filtered` | Launcher/anti-cheat filtering (`FortniteClient-Win64-Shipping.exe`) |
| 8 | `counter-strike-2` | Counter-Strike 2 | `steam_win32` | Steam-linked competitive path (`game/bin/win64/cs2.exe`) |
| 9 | `marathon` | Marathon | `empty_exe_steam_acf` | 2026 empty-`executables[]` handling via Steam `.acf` or Engine B |
| 10 | `valorant` | VALORANT | `anticheat_guarded` | Vanguard (`vgc`) safety block on Engine A + clean fallback to Engine B / IPC |

## 4. Diagnostic CLI Requirements (`scripts/diagnose-native-detection.mjs`)
Strictly read-only (`shell: false`, zero file mutations, zero Discord token reads):
1. Fetch `GET https://discord.com/api/v10/applications/detectable` and `GET https://discord.com/api/v10/games/detectable/exclusions` (with 10s timeout and graceful offline fallback).
2. For each of the 10 starter games, print: `applicationId`, `win32NonLauncherCount`, selected candidate `executables[].name`, `arguments`, and `steamAppId` (from `third_party_skus`).
3. Enumerate running Discord processes (`Discord.exe`, `DiscordPTB.exe`, `DiscordCanary.exe`, `Vesktop.exe`, `Equibop.exe`) and check UAC elevation parity between the current Node process and `Discord.exe` (flagging mismatch loudly).
4. Probe active Windows named pipes `\\.\pipe\discord-ipc-0` through `discord-ipc-9` and warn if `> 1` pipe is active.
5. Check active anti-cheat services/processes read-only (`vgc`, `vgtray.exe`, `BEService`, `EasyAntiCheat_EOS`, `FACEITService`, `SGuard64.exe`).
6. Check `rustc --version` and `cargo --version` so Phase N3 knows whether `windows-sys` `0.61` or newer is optimal.

## 5. Automated Verification Gate
```powershell
pnpm run audit:safety
pnpm typecheck
pnpm test tests/native/starter10-manifest.test.ts
```

## 6. HARD STOP — YOUR TURN TO TEST (Human Verification Gate)
After all automated checks pass, **STOP IMMEDIATELY** and ask the user to perform:
1. Run `pnpm run diag:native` in PowerShell.
2. Verify in official **Windows Discord Desktop** (not Web/Vesktop/Equibop):
   - Status is **Online**, **Idle**, or **Do Not Disturb** (never Invisible).
   - **User Settings -> Activity Privacy -> Share your detected activity with others** is **ON**.
   - **User Settings -> Data & Privacy -> Use data to personalize my Discord experience** is **ON**.
3. Paste the full output of `pnpm run diag:native` back to the agent and reply: **"N0 PASS — proceed to Phase N1."**
