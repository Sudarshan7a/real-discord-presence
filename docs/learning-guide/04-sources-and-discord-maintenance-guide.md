# 04 · Where All Knowledge Came From & "What If Discord Changes?" Repair Playbook

One of the most important questions when maintaining a tool like **Presence Studio** is:
- **Where did all these endpoints, binary byte headers, Discord store tricks, game telemetry formats, and WinRT APIs come from?**
- **If Discord (or Windows, or a game patch) changes something next month, how do I spot what broke and fix it cleanly?**

This document gives you the exact source map and a step-by-step repair playbook.

---

## Part A · Where This Knowledge Was Learned & Verified

Nothing in Presence Studio relies on guesswork or undocumented remote servers. Every protocol falls into one of **6 verifiable source categories**:

### 1. Discord Rich Presence IPC & Wire Specification
- **Official Discord Rich Presence / Game SDK Protocol:**
  - Named pipe paths on Windows: `\\.\pipe\discord-ipc-0` through `\\.\pipe\discord-ipc-9`.
  - Little-endian binary frame header: 4-byte opcode (`0=HANDSHAKE`, `1=FRAME`, `2=CLOSE`, `3=PING`, `4=PONG`) + 4-byte payload length + UTF-8 JSON.
  - Handshake frame `{ "v": 1, "client_id": "<appId>" }` followed by Discord's `READY` event.
  - Command schema: `SET_ACTIVITY` with `{ pid, activity, nonce }`, `type` (`0`, `2`, `3`, `5`), `status_display_type` (`0`, `1`, `2`), `details`, `state`, `timestamps`, `assets` (`large_image`, `large_text`, `small_image`, `small_text`, plus `_url` variants), `party`, and up to 2 HTTPS `buttons`.
- **Live & Mock Verification:** Verified locally using `tests/mock-discord-ipc.ts` (offline test suite) and live against Discord Desktop via `node scripts/live-discord-smoke-v4.mjs`.

### 2. Discord Public Unauthenticated v10 REST APIs & CDN
- **Endpoints Used:**
  - `https://discord.com/api/v10/applications/detectable` — Official list of Discord-recognized games, app IDs, and executable filenames (`src/games/discord-catalog.ts`).
  - `https://discord.com/api/v10/games/detectable/exclusions` — Executables Discord explicitly excludes from game detection (`src/shared/starter10-manifest.ts`).
  - `https://discord.com/api/v10/applications/{appId}/rpc` — Public application icon & RPC configuration metadata (`DiscordGameCatalog`).
  - `https://discord.com/api/v10/oauth2/applications/{appId}/assets` — Uploaded portal asset keys used in the custom artwork picker (`src/games/asset-inspector.ts`).
  - `https://cdn.discordapp.com/app-icons/{appId}/{iconHash}.png?size=256` — Official CDN artwork URLs (`src/shared/bundled-icons.ts`).
- **Verification Tool:** `pnpm run diag:native` (`scripts/diagnose-native-detection.mjs`) compares these live endpoints against bundled metadata and reports drift.

### 3. Discord Desktop Internals (`RunningGameStore` & `FluxDispatcher`)
- **Learned from DevTools Webpack Inspection:** By enabling DevTools in `%APPDATA%\discord\settings.json` (Discord's `DANGEROUS_ENABLE_DEVTOOLS...` setting) and inspecting Discord's frontend stores cleanly inside the Electron renderer (`window.webpackChunkdiscord_app`), we confirmed two crucial truths:
  1. Discord Desktop maintains two separate stores: **Local Rich Presence** (`SET_ACTIVITY`) and **Running Games / "Last Played"** (`RunningGameStore` + `RUNNING_GAMES_CHANGE`). Standard named-pipe RPC *never* updates `RunningGameStore`.
  2. Rather than hardcoding Webpack module numbers that break every Discord release, `src/core/console-snippet-generator.ts` locates stores dynamically by checking method names (`getRunningGames`, `getGameForPID`, `dispatch`, `subscribe`).

### 4. Game-Official Telemetry, Log Formats, Mod Bridges & Shared Memory
- **Valve Game State Integration (CS2, Dota 2):** Official `gamestate_integration_*.cfg` HTTP POST to `http://127.0.0.1:3713`.
- **Riot Games Local Interfaces:**
  - League of Legends Live Client Data API (`https://127.0.0.1:2999/liveclientdata/allgamedata`).
  - Riot Client read-only `lockfile` (`%LOCALAPPDATA%\Riot Games\Riot Client\Config\lockfile`) + local `/chat/v4/presences`.
- **War Thunder Local Web Telemetry:** `http://127.0.0.1:8111/state`, `/indicators`, `/mission.json` (deliberately ignoring `/map_obj.json` cheat radar data).
- **Racing & Flight Sims:** Forza DataOut UDP (`127.0.0.1:8001` / UWP `CheckNetIsolation`), BeamNG OutGauge UDP (`127.0.0.1:4444`), F1 UDP, and strictly read-only named shared memory (`Local\IRSDKMemMapFileName`, `MumbleLink`, `acpmf_physics`, `acpmf_graphics`, `acpmf_static`).
- **Plain-Text Engine Logs & Mod Conventions:** Unity (`Player.log`), Path of Exile (`Client.txt`), Warframe (`EE.log`), Roblox (`[BloxstrapRPC]`), CitizenFX FiveM/RedM (`CitizenFX.log`), StarCraft II (`:6119`), and offline curated telemetry research playbooks (`docs/v4/rea-playbooks/`).

### 5. Microsoft Windows WinRT & Security Documentation
- **Windows Graphics Capture (`Windows.Graphics.Capture`) & WinRT OCR (`Windows.Media.Ocr`):** Used inside `sidecar/presence-vision-sidecar` (`windows-capture` v1.4 + `windows` v0.58) so frame capture and text recognition use built-in Windows APIs with zero cloud calls and zero game-memory reads.
- **UIPI (User Interface Privilege Isolation) & AppContainer (`CheckNetIsolation`):** Explains `EACCES` errors when Discord runs as Administrator (`electron/main/wizards-service.ts`) and why UWP Store titles like Forza block loopback UDP until exempted.
- **Win32 Zero-CPU Child Cleanup:** `stdin` EOF exit contract in `sidecar/presence-stub/src/main.rs`.

### 6. Strictly Allowlisted Public Escalation APIs (V4 `C6`)
- Only 11 verified public HTTPS game/ladder domains are permitted by `C6_ALLOWED_HOSTS` in `src/shared/dossier-schema.ts`:
  `open.faceit.com`, `api.opendota.com`, `api.chess.com`, `lichess.org`, `osu.ppy.sh`, `api.steampowered.com`, `raider.io`, `enka.network`, `akasha.cv`, `aoe4world.com`, `www.bungie.net` — cached for at least 5 minutes (`C6_MIN_CACHE_TTL_MS`).

---

## Part B · First-Response Diagnostic Checklist

Before editing any code when something stops working, run these three fast checks in order:

1. **Export Debug Bundle (Inside Settings) & Check Wizards:** Click the Titlebar IPC pill (or bottom-right gear icon) -> *Detection & Packs* tab to check Elevation Parity, Valve GSI, or Forza UWP exemption.
2. **Run Native Pipeline Diagnostics:**
   ```powershell
   pnpm run diag:native
   ```
   Probes `discord-ipc-0..9`, checks `%APPDATA%` / `%LOCALAPPDATA%` paths, and verifies live Discord detectable game APIs.
3. **Run Live IPC Smoke Test (with Discord Desktop running):**
   ```powershell
   node scripts/live-discord-smoke-v4.mjs
   ```
   Sends a real handshake + `SET_ACTIVITY` frame and prints Discord's raw JSON response or rejection code.

---

## Part C · "What If Discord (or a Game) Changes?" — 8 Repair Playbooks

### Scenario 1 · Console Bridge ("The Bridge") Stops Linking or Updating Registered Games
- **Symptoms:** Discord DevTools prints `"[GPE Bridge] No webpackChunk* found"`, `"Store resolution failed"`, `403 Forbidden`, or CSP error; or badge shows `Connected` yet Registered Games stays blank.
- **Why it happens:** Discord renamed its global Webpack chunk array (`webpackChunkdiscord_app`), refactored `RunningGameStore` method names, changed the `LOCAL_ACTIVITY_UPDATE` / `RUNNING_GAMES_CHANGE` Flux action shape, added a new Discord domain origin, or tightened CSP.
- **How to investigate:** Open Discord DevTools (`Ctrl+Shift+I`) -> Console and inspect:
  ```js
  Object.getOwnPropertyNames(window).filter((k) => k.toLowerCase().includes('webpack'))
  ```
  Then inspect active `RunningGameStore` prototype keys and Flux action strings.
- **Exact files to edit:**
  - `src/core/console-snippet-generator.ts` (`generateConsoleBridgeSnippet` — store predicates `isRgs`/`isDisp`, 6 getter patches, `toEntry`, dispatched action names)
  - `src/core/console-bridge-server.ts` (`ALLOWED_DISCORD_ORIGINS`, `DEFAULT_BRIDGE_PORTS`)
  - `src/core/console-bridge-driver.ts` (wire activity/game translation)
- **Verify fix:** `pnpm typecheck; pnpm test tests/native/console-bridge.test.ts`

### Scenario 2 · Discord Rejects `SET_ACTIVITY` or Strips Buttons, Links, Artwork, or `status_display_type`
- **Symptoms:** Logs show `RPC_REJECTED`; friend list shows "Playing Game" instead of State/Details even with `status_display_type` set; animated WebP or buttons disappear.
- **Why it happens:** Discord changed string limits, added/removed valid activity `type` or `status_display_type` numbers, modified `buttons` or `details_url`/`state_url` validation rules.
- **How to investigate:** Run `node scripts/live-discord-smoke-v4.mjs` and check Discord's official Rich Presence docs changelog. *(Reminder: Discord always hides clickable buttons on your own profile card — check from an alt/friend account or Presence Studio preview!)*
- **Exact files to edit:**
  - `src/discord/payload-sanitizer.ts` (`sanitizeActivity` text caps, allowed `type`, allowed `status_display_type`, button & HTTPS URL validation)
  - `src/shared/activity-composer.ts` (`clampDiscordString`, `composeActivity`)
  - `src/core/activity-builder.ts` (`buildPresencePayload`, `computeSessionTimestamps`)
  - `src/core/priority-arbitrator.ts` (`applyManualOverrides`)
  - `src/shared/types.ts` & `src/shared/pack-schema.ts`
- **Verify fix:** `pnpm typecheck; pnpm test tests/payload-sanitizer.test.ts tests/v3/priority-arbitrator.test.ts`

### Scenario 3 · Discord Desktop Is Running, Yet Launcher Stays "Disconnected"
- **Symptoms:** Titlebar IPC pill says `Disconnected`, `NO_DISCORD_PIPE`, `HANDSHAKE_TIMEOUT`, or `PIPE_ACCESS_DENIED`.
- **Why it happens:** Either Discord Desktop restarted elevated as Administrator (Windows UIPI blocks standard-user access), or Discord changed the pipe path (`\\.\pipe\discord-ipc-0..9`), opcode table (`0..4`), or handshake JSON (`{ v: 1, client_id }`).
- **Exact files to edit:**
  - `src/discord/ipc-framing.ts` (`getDefaultDiscordPipePath`, `DiscordOpCode`, `encodeDiscordFrame`, `decodeDiscordFrames`)
  - `src/discord/pipe-discovery.ts` (`discoverDiscordPipes`)
  - `src/discord/ipc-client.ts` (`HardenedDiscordIpc`)
- **Verify fix:** `pnpm run diag:native; pnpm test tests/ipc-client.test.ts`

### Scenario 4 · Missing Game Icons, `INVALID_CLIENT_ID`, or Catalog Sync Failure
- **Symptoms:** A game card shows a 2-letter monogram instead of artwork; `INVALID_CLIENT_ID` appears; `/applications/detectable` fails or returns changed JSON fields.
- **Why it happens:** Discord deleted or migrated a game's Application ID, changed CDN icon URL structure, or updated v10 API field names.
- **Exact files to edit:**
  - `src/shared/bundled-icons.ts` (`DEPRECATED_APP_ID_MIGRATIONS`, `repairDiscordAppId`, `BUNDLED_APP_ICONS_BY_APP_ID`)
  - `src/shared/discord-game-metadata.ts` & metadata JSON
  - `src/games/discord-catalog.ts` & `src/games/asset-inspector.ts`
  - `packs/**/*.json` and `dossiers/**/*.json`
- **Verify fix:** `pnpm run compile:dossiers; pnpm run validate:packs; pnpm test tests/v4/game-integrity-and-fallback.test.ts`

### Scenario 5 · Local Process Stub Fails to Trigger "Last Played" History
- **Symptoms:** Stub runs past `02:00` (`History Eligible`), yet Discord's Registered Games / Last Played does not recognize the game; or a game patch changed its `.exe` or added kernel anti-cheat.
- **Why it happens:** Discord updated its detectable executable list/exclusions, requires window/PE cues in newer client builds, or the game renamed its binary / added anti-cheat.
- **Exact files to edit:**
  - `src/games/executable-resolver.ts` (`findGuardedAntiCheatServices`, `resolveStubExecutable`)
  - `src/shared/starter10-manifest.ts` (`isStarterCandidateExcluded`, `selectStarter10Candidate`)
  - `src/core/stub-safety-policy.ts`
  - `sidecar/presence-stub/src/main.rs` (rebuild binary with `pnpm run build:stub`)
- **Verify fix:** `pnpm test tests/stub/executable-resolver.test.ts tests/stub/e2e-stub-matrix.test.ts`

### Scenario 6 · Discord Tightens Rate Limits (Updates Drop or Lag)
- **Symptoms:** Rapid scene transitions disappear or take too long to update.
- **Where tuned:** Coalesce / interval timing inside `src/core/priority-arbitrator.ts` (15s trailing IPC coalescer & 2s burst merge) and `src/core/presence-manager.ts`, plus reconnect/command timeouts inside `src/discord/ipc-client.ts`.
- *(Note: Switching via **Engine B Console Bridge** bypasses Discord's 15.5s named-pipe coalescer altogether.)*

### Scenario 7 · A Game Patch Breaks Auto-Detection (Clusters A/B/C/D or V4 C1–C6)
- **No-Code Quick Fix for HUD Changes (Cluster D):** Open **Vision ROI Studio (`Ctrl+3`)**, grab a frame or load a screenshot, drag the ROI box over the moved UI element, test regex, and click **Save Override to User Pack** (`%APPDATA%\game-presence-emulator\packs\`).
- **Code Fix for API / Log Changes:**
  - Cluster A local APIs: `src/detectors/cluster-a/*.ts` & `src/v4/engines/c1-adapters/*.ts`
  - Cluster B/C2 log regex/paths: `src/detectors/cluster-b/log-rule-profiles.ts` & `dossiers/**/*.json`
  - Cluster C / C5 mod bridges & window titles: `src/detectors/cluster-c/*.ts` & `src/v4/engines/c5-mod-bridge.ts`
  - Vision Rust pipeline (`presence-vision-sidecar.exe`): `sidecar/presence-vision-sidecar/src/*.rs` (rebuild with `cargo build --release --manifest-path sidecar/presence-vision-sidecar/Cargo.toml`)
- **Always validate after pack/dossier edits:** `pnpm run compile:dossiers; pnpm run validate:packs; pnpm run test:replays`

### Scenario 8 · Windows Update / UIPI Elevation / UWP Sandbox Issues
- **Symptoms:** `PIPE_ACCESS_DENIED` (`EACCES`) or Forza Horizon UDP telemetry silent.
- **How to fix without code changes:** Click the Titlebar IPC pill -> *Detection & Packs* tab -> click **Elevation Health** or **Forza UWP Wizard** (`checkAdminElevationParity` / `checkForzaUwpLoopback`).
- **Source files if Windows behavior changes:** `electron/main/wizards-service.ts`, `src/detectors/cluster-a/udp-telemetry-detector.ts`.

---

## Part D · Required Verification Gate After Any Code Change

Always follow the repository rule (`pnpm`-only, never `npm` or `npx`) after fixing or updating anything:

```powershell
pnpm run audit:safety
pnpm run validate:packs
pnpm typecheck
pnpm test
pnpm run test:replays
pnpm build
```
