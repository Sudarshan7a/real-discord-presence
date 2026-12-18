# Phase N4: Steam `.acf` Stager (Empty-`executables[]` Games) & Anti-Cheat Safety Guard

## 1. Objective & Scope
Handle the two hardest real-world 2026 edge cases safely:
1. **Opt-In Steam `.acf` Stager (`src/core/steam-acf-stager.ts`):** Supports 2026 games whose Discord catalog lists `executables: []` alongside a Steam SKU (e.g., *Marathon*) by staging a safe, reversible `appmanifest_<steamAppId>.acf` and copied GUI stub under `steamapps\common\<installdir>\`.
2. **Pre-Flight Safety Policy (`src/core/stub-safety-policy.ts`):** Prevents Engine A from ever colliding with a running real game, an active kernel anti-cheat service (like Vanguard `vgc` for *VALORANT*), or mismatched UAC elevation levels.

## 2. Target Files & LOC Budgets
- `src/core/steam-acf-stager.ts` (< 220 LOC) — Read-only Steam library discovery, strict "never clobber real installs" guard, managed `.acf` writer, `managed-acf.json` registry, and 1-click full cleanup
- `src/core/stub-safety-policy.ts` (< 180 LOC) — Deterministic pre-flight evaluator returning `{ allowed: boolean; blockReason: StubBlockReason | null; details: string }`
- `tests/native/steam-acf-and-safety-policy.test.ts` (< 220 LOC) — Tests real-manifest clobber protection, cleanup, Vanguard blocking, real-game collision, and UAC mismatch

## 3. Steam `.acf` Stager Safety Invariants (`src/core/steam-acf-stager.ts`)
- **Opt-In Only:** Disabled by default (`allowSteamAcfStaging: false`); requires explicit user consent in Settings.
- **Never Clobber Real Installs:** Before writing `appmanifest_<steamAppId>.acf`, check if the file already exists. If it exists AND is NOT tracked in our `managed-acf.json` (and does not contain our `// gpe-managed-manifest` marker), **abort immediately** and treat the game as genuinely installed—never overwrite or delete a user's real Steam manifest.
- **Minimal Reversible Manifest:** Write clean VDF fields (`appid`, `Universe "1"`, `name`, `StateFlags "4"`, `installdir`) plus marker comment, copy PE-stamped stub into `steamapps\common\<installdir>\<exeName>`, and record exact paths in `<userData>/state/managed-acf.json`.
- **Discord Restart Advisory:** When creating a brand-new `.acf` file for the first time, return `restartDiscordRecommended: true` so the UI informs the user that Discord Desktop may need a single restart to index the new Steam manifest.
- **1-Click Cleanup (`cleanupAllManagedAcf()`):** Stops any active stub, removes ONLY files listed in `managed-acf.json` after verifying the marker comment, and clears the manifest registry.

## 4. `StubSafetyPolicy` Pre-Flight Evaluation Order (`src/core/stub-safety-policy.ts`)
Evaluate in strict priority order before Engine A spawns anything:
1. `REAL_GAME_RUNNING`: Real game process detected on `pid !== activeStubPid` -> block stub and yield to real PID.
2. `ANTICHEAT_ACTIVE`: Read-only check detects active anti-cheat (`vgc`, `vgtray.exe`, `BEService`, `EasyAntiCheat_EOS`, `FACEITService`, `SGuard64.exe`) matching the game's `antiCheatGuard` -> block Engine A cleanly (`Paused · Anti-Cheat Active`).
3. `ELEVATION_MISMATCH`: Electron runs elevated while `Discord.exe` runs non-elevated (or vice versa) -> block Engine A and display UAC fix instructions.
4. `NO_NATIVE_SIGNATURE`: Game has no valid Win32 `executables[]` AND (`!steamAppId` or `!allowSteamAcfStaging`) -> block Engine A and recommend Engine B or IPC-Only.

## 5. Automated Verification Gate
```powershell
pnpm run audit:safety
pnpm typecheck
pnpm test tests/native/steam-acf-and-safety-policy.test.ts
```

## 6. HARD STOP — YOUR TURN TO TEST (Safety Guard & `.acf` Verification)
After automated checks pass, **STOP IMMEDIATELY** and guide the user through:
1. In **Win32 GUI Stub** mode, attempt to start **VALORANT** while Vanguard (`vgc`) is active -> verify Engine A **refuses** to spawn `VALORANT-Win64-Shipping.exe` and clearly reports `Paused · Anti-Cheat Active` (falling back safely to IPC-only or Console Bridge).
2. Enable **Steam `.acf` Staging (Opt-In)**, test **Marathon** (or another empty-`executables[]` Steam title), restart Discord once if prompted, verify detection, and then click **Clean Up Managed `.acf` Files** to confirm zero leftover files in `steamapps\`.
3. Reply: **"N4 PASS — proceed to Phase N5."**
