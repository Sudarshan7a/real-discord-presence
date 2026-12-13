# Phase V3-07: Cluster C — Window Titles & Authorized Mod Bridges (10 Games)

## 1. Scope & Non-Goals
- **In Scope:**
  - Build `WindowAndBridgeDetector` (`C_WINDOW_MOD`, `confidence = 0.75`) combining read-only OS window-title parsing with a standardized local JSON status-file watcher for opt-in, safe community mods/addons.
  - Cover all **10 Cluster C games** (completing **28 pure-TypeScript live auto-detected games** across Clusters A, B, and C):
    1. **Minecraft** (launcher/window titles + `latest.log` + optional CraftPresence/Fabric JSON bridge)
    2. **Hytale** (Hytale Launcher window titles & client logs)
    3. **World of Warcraft** (Retail Midnight 12.2 / Classic / Forever — window title + authorized Lua addon / `RichForever`-compatible bridge)
    4. **Geometry Dash** (optional Geode SDK DRPC status bridge)
    5. **Stardew Valley** (optional SMAPI JSON bridge / save-directory metadata)
    6. **The Sims 4** (optional single-player Python script JSON bridge)
    7. **Cyberpunk 2077** (optional single-player RED4ext status bridge)
    8. **GTA V / FiveM** (`CitizenFX.log` + default `yieldToNative: true` when FiveM native Cfx RPC is active)
    9. **RDR2 / RedM** (`CitizenFX.log` + default `yieldToNative: true` when RedM native Cfx RPC is active)
    10. **Rocket League** (optional PC BakkesMod JSON bridge)
- **Non-Goals:** Do not bundle third-party game mods or use memory-reading bridges (e.g., reject ClrMD Terraria readers).

## 2. Exact File Delta
- **CREATE** `src/detectors/cluster-c/window-title-detector.ts` (<200 LOC) — Regex rules matching active window titles into `DetectedGameState`.
- **CREATE** `src/detectors/cluster-c/mod-bridge-watcher.ts` (<220 LOC) — Watches `%APPDATA%/<app>/bridges/<gameId>.json` with Zod schema validation and atomic-write retry handling.
- **CREATE** `src/detectors/cluster-c/cfx-log-detector.ts` (<170 LOC) — Parses FiveM/RedM `CitizenFX.log` server/RP state with automatic native-yield coordination.
- **CREATE** `src/detectors/cluster-c/index.ts` (<90 LOC) — Registers all 10 Cluster C detectors.
- **CREATE** `tests/v3/cluster-c.test.ts` (<240 LOC) — Unit tests for window-title parsing, atomic JSON bridge updates, malformed bridge resilience, and FiveM/RedM native-yield handoff.

## 3. Anti-Cheat & Security Invariants
- Validate every incoming bridge JSON file with Zod; reject oversized files (`> 64 KB`) and sanitize all string fields.
- Never inject DLLs or read process memory; bridges are strictly opt-in user-installed mods writing plaintext JSON to disk.

## 4. Verification Gate
```bash
pnpm typecheck && pnpm test tests/v3/cluster-c.test.ts
```
