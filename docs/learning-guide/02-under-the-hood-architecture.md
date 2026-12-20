# 02 · Under the Hood: Complete Architecture & How Everything Works

Think of **Presence Studio** as an **airport air-traffic controller** sitting between your PC/games and Discord Desktop. It does **zero** memory hacking, reads **zero** Discord credentials, and only communicates through documented OS/local channels or user-initiated tools.

---

## 1. End-to-End Architecture Diagram

```mermaid
flowchart LR
    OS["Windows OS<br/>ProcessWatcher (3s)<br/>WMI/PowerShell Read-Only"] --> PR["3-Tier PackRegistry<br/>User > Curated > Archetype"]
    A["Cluster A (1.00)<br/>Local APIs / UDP / GSI"] --> ARB
    B["Cluster B (0.85)<br/>Read-Only Log Tail"] --> ARB
    C["Cluster C (0.80)<br/>Mod JSON / Window Title"] --> ARB
    D["Cluster D (0.75)<br/>Rust WGC + WinRT OCR"] --> ARB
    FLOW["Level 7 Fallback<br/>SessionFlowEngine"] --> ARB
    STAGE["Manual Composer<br/>Ctrl+Enter / Lock"] --> ARB

    ARB["7-Level PriorityArbitrator<br/>Hysteresis · 90s Grace · 15s Coalesce"] --> PM["PresenceManager<br/>opQueue · Privacy · AFK · Conflicts"]

    PM -->|if Bridge Connected| ENGB["Engine B: ConsoleBridgeServer<br/>ws://127.0.0.1:23210 / 43210"]
    PM -->|default Pipe RPC| ENGA["HardenedDiscordIpc<br/>8-Byte Frame + PayloadSanitizer"]
    PM <--> STUB["Engine A: StubCoordinator<br/>107 KB Rust Exe + SafetyPolicy"]

    ENGA -->|Named Pipe| DISC["Discord Desktop<br/>\\\\.\\pipe\\discord-ipc-0..9"]
    ENGB -->|Flux Dispatch| DISC

    subgraph V4["V4 6-Channel Telemetry Pipeline (Inspector + Replay Matrix)"]
        C16["C1(1.00) C5(0.92) C2(0.85) C3(0.80) C4(0.75) C6(0.70)"] --> BUS["TelemetryBus"] --> FUS["FusionOrchestrator (3s dwell)"] --> PG["PrestigeGate + PrestigeCopyCompiler"]
    end
```

---

## 2. Zero Backdoors & Safety Proof (`scripts/audit-safety.mjs`)

Presence Studio includes a build-enforced static security scanner (`pnpm run audit:safety`) that scans every `.ts`, `.tsx`, `.js`, `.mjs`, `.cjs`, `.rs`, and `.html` file inside `src/`, `electron/`, and `sidecar/`. **The build refuses to verify if any banned pattern ever enters the codebase:**

1. **Zero Game-Process Memory Manipulation:** Process memory reading, remote thread allocation, global Win32 API hooks, and external DLL injection APIs are explicitly forbidden across TypeScript and Rust.
   - *One tightly scoped exception:* `sidecar/presence-vision-sidecar/src/official_shm.rs` may call `OpenFileMappingW` **strictly against 5 documented sim/MMO telemetry shared-memory exports** (`Local\IRSDKMemMapFileName`, `MumbleLink`, `acpmf_physics`, `acpmf_graphics`, `acpmf_static`) using `FILE_MAP_READ`.
2. **Zero Discord Token Theft:** Never touches Discord's `Local Storage/leveldb`, never reads MFA/auth tokens, never calls Discord Quest endpoints (`discord.com/api/v*/quests`), and ignores War Thunder's tactical cheat radar endpoint (`/map_obj.json`).
3. **Zero Unsafe Shell or Dynamic Code Execution:** `shell: true` is forbidden when spawning child processes (including `presence-stub.exe` and `presence-vision-sidecar.exe`); `eval(`, `new Function(`, `dangerouslySetInnerHTML`, `.innerHTML =`, `.outerHTML =`, `nodeIntegration: true`, `contextIsolation: false`, `webSecurity: false`, TLS bypass (`NODE_TLS_REJECT_UNAUTHORIZED`), and external Google Font CDNs are all forbidden.
4. **Strict Loopback & Path Containment:** V4 `C1` adapters can only touch `127.0.0.1` / `localhost` / `::1`; log/save path resolution (`resolveSafeGamePath`) blocks `..` traversal and UNC (`\\server\share`) paths; stub staging verifies canonical path containment (`assertContainedPath`) before writing or deleting any file.

---

## 3. Electron Security & Typed IPC Contract

Presence Studio runs **three separate Electron environments**:

1. **Electron Main Process (`electron/main/`):** Trusted Node/Windows host process. Owns `PresenceManager`, `LibraryStore`, `PackRegistry`, `V3RuntimeCoordinator`, `ConsoleBridgeServer`, `StubCoordinator`, `HotkeyManager`, `TrayController`, and raw Windows pipe sockets.
2. **Preload Bridge (`electron/preload.ts`):** Runs in an isolated bridge with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`. Exposes a single frozen surface (`window.presenceApi`) using `contextBridge.exposeInMainWorld`.
3. **Sandboxed React Renderer (`src/renderer/`):** Pure UI with **zero direct filesystem, process, or pipe access**. Enforces strict Content Security Policy (CSP).

**Single Source of Truth (`src/shared/ipc-contract.ts`):**
Every IPC invoke channel (`IpcInvokeMap`) and every pushed event (`IpcEventMap`) is declared once in `src/shared/ipc-contract.ts`. Main handlers use `handleIpc(channel, fn)`, and Preload invokes via the exact same channel types (`arbitrator:setManualActivity`, `bridge:getStatus`, `v4:getSnapshot`, etc.), making Main–Preload–Renderer type drift a compile-time error.

---

## 4. How Presence Talks to Discord Desktop (`src/discord/`)

### Pipe Discovery (`src/discord/pipe-discovery.ts`)
- Discord Desktop creates local Windows named pipes at `\\.\pipe\discord-ipc-0` through `\\.\pipe\discord-ipc-9`.
- `discoverDiscordPipes` probes slots `0..9`, records connectable vs `EACCES` (UIPI elevation mismatch) vs `ENOENT` sockets, and distinguishes real pipe sockets cleanly.

### Binary Wire Framing (`src/discord/ipc-framing.ts`)
Unlike HTTP JSON APIs, Discord's local IPC pipe expects a tiny **8-byte little-endian binary header** immediately before every UTF-8 JSON payload:

```
┌───────────────────────────┬───────────────────────────┬────────────────────────────────┐
│ Bytes 0..3 (UInt32LE)     │ Bytes 4..7 (UInt32LE)     │ Bytes 8..(8 + Length - 1)      │
│ Opcode (0..4)             │ JSON Byte Length          │ UTF-8 Encoded JSON Payload     │
└───────────────────────────┴───────────────────────────┴────────────────────────────────┘
```

- `encodeDiscordFrame(opcode, payload)` and `decodeDiscordFrames(buffer)` handle chunked or concatenated TCP/pipe frames safely (returning `{ frames, remainder }`).
- **Opcodes (`DiscordOpCode`):**
  - `0` (`HANDSHAKE`): First packet sent after pipe connect: `{ v: 1, client_id: appId }`.
  - `1` (`FRAME`): Standard JSON command frame (`SET_ACTIVITY`, `DISPATCH`).
  - `2` (`CLOSE`): Graceful disconnect frame.
  - `3` (`PING`) / `4` (`PONG`): 30-second keepalive heartbeat to notice stale sockets quickly.

### Handshake, `SET_ACTIVITY`, Reconnects & Trace Ring Buffer (`src/discord/ipc-client.ts`)
1. `HardenedDiscordIpc.connect(appId)` discovers pipes, connects the socket, sends Opcode `0` `{ v: 1, client_id: appId }`, and waits for Discord's `READY` dispatch.
2. `setActivity(pid, activity)` wraps your sanitized activity inside:
   ```json
   {
     "cmd": "SET_ACTIVITY",
     "args": { "pid": 12345, "activity": { ... } },
     "nonce": "uuid-v4"
   }
   ```
   (Passing `activity: null` clears the card.)
3. Uses a UUID `nonce` promise map, exponential reconnect backoff, and records the last **25** `IpcTraceEntry` frames in a ring buffer for diagnostics without unbounded memory growth.

### Payload Sanitization (`src/discord/payload-sanitizer.ts`) & Composer (`src/shared/activity-composer.ts`)
Every outgoing activity goes through `sanitizeActivity(input)`:
- **2-char minimum rule:** Discord rejects 1-character strings like `"A"`. Single-character strings are right-padded with a space (`"A "`, minimum length 2).
- **Hard Discord caps:** **128** chars for `details`, `state`, and image tooltips; **512** chars for `https://` URLs; **256** chars for image keys/URLs; **1–32** char button labels; max **2** buttons.
- **Allowed enum sets:** `type` restricted to `[0, 2, 3, 5]` (Playing / Listening / Watching / Competing); `status_display_type` restricted to `[0, 1, 2]`.
- **HTTPS-only links:** `details_url`, `state_url`, `assets.large_url`, `assets.small_url`, and button `url` values are stripped if not valid `https://`.
- **Asset fallback & Repair (`src/shared/bundled-icons.ts`):** `repairDiscordAppId` remaps deprecated IDs, `resolveGameIconUrl` checks bundled local/CDN icons, and `resolveActivityAssetUrl` swaps invalid placeholder image keys cleanly.
- **Privacy & Solo-Lock (`composeActivity`):** Masks raw IPv4 strings (`containsRawIpv4`) and strips `party` counts whenever `soloRequired` / `soloLocked` is true.

---

## 5. 7-Level Priority Arbitrator & `PresenceManager` (`src/core/`)

### Why Arbitration Exists
Without an Arbitrator, two sources (say, a running Flow step and a Cluster B log line, or Manual edits while Cluster D scans a loading screen) would overwrite each other every second and hit Discord's rate limit.

### The 7 Priority Levels (`src/core/priority-arbitrator.ts`)
Ordered strictly highest-to-lowest:
1. **`manual_lock`:** You enabled **Manual Lock** (`Ctrl+Shift+L`). Detectors cannot change your Discord status; incoming detections generate a **Pending Detection Offer** for you to Accept or Dismiss.
2. **`native_yield`:** You enabled **Yield to Native** (`Ctrl+Shift+Y`), and an excluded/native Discord process owns presence (e.g., official game SDK / Discord Quest).
3. **`cluster_a`:** Official Localhost API (`confidence 1.00`).
4. **`cluster_b`:** Read-only Game Log Tail (`confidence 0.85`).
5. **`cluster_c`:** Mod Bridge / CfX Log / Window Title (`confidence 0.80`).
6. **`cluster_d`:** Rust Vision WGC + WinRT OCR / Emblems (`confidence 0.75`). Requires **2 consecutive matching ticks** (2-tick hysteresis) before promoting to stop single-frame loading-screen flicker.
7. **`session_flow` / `manual`:** Stage Composer preset or Session Flow Timeline fallback.

Other built-in Arbitrator safeguards:
- **90-Second Alt-Tab Grace TTL:** If your game loses focus briefly while you reply on Discord or check Chrome, your presence stays active for `90s` instead of whipping back and forth.
- **15-Second Trailing IPC Coalescer:** Batches rapid changes when talking to raw Discord pipes so you don't hit Discord's rate limits (bypassed automatically when **Console Bridge Engine B** is connected for <50 ms switches!).
- **Draft Override Merging (`applyManualOverrides`):** When you click **Apply Presence** with custom `statusDisplayType`, `detailsUrl`, `stateUrl`, `largeImage`, `smallImage`, `buttons`, or `timerMode` / `countdownMinutes`, `PriorityArbitrator` stores those overrides on the manual state so `activity-builder.ts` applies them consistently across timer modes (`elapsed`, `step`, `countdown`, `none`).

### `PresenceManager` (`src/core/presence-manager.ts`)
- **Single-File Async Operation Queue:** Every turn-on, update, switch-game, reconnect, or turn-off runs sequentially through `PresenceManager`'s internal `opQueue` so switching App IDs never races against an in-flight `SET_ACTIVITY`.
- **1-Minute Dynamic Template Tick:** If your active copy contains `{{time}}` or `{{date}}`, `PresenceManager` checks once per minute and only pushes updates when the formatted string changes.
- **5-Second Automation Guard Tick:** Evaluates `isWithinQuietHours` + `shouldTriggerIdleAfk` (from `src/core/privacy-guard.ts`) + `ConflictWatcher` (`parseTasklistCsv`), cleanly pausing or switching to your AFK preset without wiping your draft.
- *(Note: `ActivityLifecycleManager` in `src/core/activity-lifecycle-manager.ts` is an auxiliary lifecycle state machine covered by unit tests, while the live Electron runtime boots `PresenceManager` + `V3RuntimeCoordinator` + `ConsoleBridgeDriver` in `electron/main/index.ts`.)*

---

## 6. Detection Engine Internals: V3 Clusters A–D & V4 6-Channel Fusion

### V3 Live Runtime (`src/core/v3-runtime-coordinator.ts` + `src/detectors/`)
- **`ProcessWatcher` (`src/core/process-watcher.ts`):** Polls read-only PowerShell process list + `GetForegroundWindow` every ~3s, ignores Presence Studio's own PID and active stub PID, and notifies `V3RuntimeCoordinator`.
- **Cluster A (`src/detectors/cluster-a/`):** `ValveGsiDetector` (`127.0.0.1:3713` HTTP POST), `LolLiveClientDetector` (HTTPS `127.0.0.1:2999/liveclientdata/allgamedata`), `WarThunderDetector` (`127.0.0.1:8111` strictly skipping `map_obj.json`), `UdpTelemetryDetector` (Forza DataOut & BeamNG OutGauge).
- **Cluster B (`src/detectors/cluster-b/`):** `LogTailEngine` (opens logs read-only `'r'`, seeks last `64 KB`, tracks byte offset + file rotation), `LogBurstCoalescer` (`2,000 ms` debounce), `log-rule-profiles.ts` + `roblox-corestrap-parser.ts`.
- **Cluster C (`src/detectors/cluster-c/`):** `ModBridgeWatcher` (watches `%APPDATA%\game-presence-emulator\bridges\`, max `64 KB`, TTL `30s`), `CfxLogDetector` (strips IPv4/IPv6 with `maskRawIpAddresses`), and `WindowTitleDetector` (`parseWindowTitle`).
- **Cluster D (`src/detectors/cluster-d/vision-supervisor.ts`):** Zero-idle-RAM supervisor. Launches `sidecar/bin/presence-vision-sidecar.exe` only when the active Cluster D game window is in the foreground, streams NDJSON commands over stdin, and kills cleanly on blur/exit.

### V4 6-Channel Pipeline (`src/v4/` + `dossiers/*.json`)
V4 powers the **63 Game Dossiers** (`src/generated/v4-dossiers.json`), the **126-case Replay Verification Matrix** (`pnpm run test:replays`), and the live **V4 Signal Inspector Drawer (`Ctrl+Shift+I`)**:
- **Channels & Authority Weights (`src/v4/telemetry-types.ts`):** `C1` Local Loopback/SHM (**1.00**) > `C5` Mod Bridge (**0.92**) > `C2` Log FSM (**0.85**) > `C3` Save/Replay Header (**0.80**) > `C4` Vision FSM w/ Levenshtein Dictionary (**0.75**) > `C6` Public Escalation API (**0.70**, strict `C6_ALLOWED_HOSTS` allowlist + min `5 min` cache TTL).
- **`TelemetryBus` -> `FusionOrchestrator` (`3s` dwell hysteresis) -> `PrestigeGate` (`strict` / `balanced` / `off` across 13 ranked ladders) -> `PrestigeCopyCompiler`** (`cleanAndClampDiscordField` + template conditional blocks like `{{#if prestige}}...{{/if}}`).

---

## 7. Rust Sidecars (`sidecar/`)

### Vision Sidecar (`sidecar/presence-vision-sidecar/`)
- **Capture (`capture.rs`, `wgc_capture.rs`):** Official single-shot Windows Graphics Capture (`windows-capture`) on focused HWND, or offline PNG loading (`capture_window_or_replay`) for ROI Studio testing.
- **Stage 1 Fast Gate (`pipeline.rs`):** Computes a **64-bit difference hash (`compute_dhash_64`)** and checks HSV pixel anchors (`hsv_in_range`, `evaluate_pixel_anchor`). If Hamming distance hasn't changed (`should_skip_stage2`), expensive OCR is skipped!
- **Stage 2 OCR & Emblem Matching (`pipeline.rs`, `ocr_burst.rs`, `emblem_matcher.rs`):** Projects normalized `LayoutAnchor` coordinates (`roi.rs`) to real pixel rects, runs **3-sample WinRT OCR burst majority voting** (`evaluate_burst_winrt`), extracts **16×16 cosine-similarity emblem signatures**, and optionally samples the **5-target official SHM allowlist** (`official_shm.rs`).

### Local Process Stub (`sidecar/presence-stub/src/main.rs`)
- Compiled release binary (`~107 KB`): does zero network, zero window creation, zero disk scans. Simply blocks waiting on `stdin` EOF (or signals) so its OS process exits automatically at the exact millisecond Electron exits, even on a crash!

---

## 8. Console Bridge ("The Bridge") & Process Stub Managers (`src/core/`)

### Engine B — `ConsoleBridgeServer` & `console-snippet-generator.ts`
- Starts an HTTP/WebSocket listener bound strictly to **`127.0.0.1`** on port **`23210`** (fallback **`43210`**).
- Rejects any WebSocket upgrade unless **all 4 checks pass**: loopback address (`127.0.0.1`/`::1`), loopback `Host` header, allowed Discord origin (`discord.com`, `ptb.discord.com`, `canary.discord.com`), exact protocol (`gpe-console-bridge-v1`), and matching per-session 24-byte random hex `token`.
- Inside Discord DevTools, the generated snippet reads Webpack chunk array `window.webpackChunkdiscord_app` read-only to grab the internal Flux Dispatcher and `RunningGameStore`, wraps 6 read methods cleanly (`getRunningGames`, `getVisibleRunningGames`, `getCurrentGameForAnalytics`, `getGameForPID`, `isLaunchable`, `getRunningDiscordApplicationIds`), and dispatches `LOCAL_ACTIVITY_UPDATE` + `RUNNING_GAMES_CHANGE`.

### Engine A — `StubCoordinator`, `StubProcessManager`, `StubSafetyPolicy`
- **Hard Guardrails (`StubSafetyPolicy`):** Refuses to spawn a stub if the real game is already running, if UAC elevation differs from Discord, if any guarded kernel anti-cheat service (`findGuardedAntiCheatServices` + `queryWindowsAntiCheatRuntimes`: Vanguard `vgk`/`vgc`, ACE, FACEIT, BattlEye, EAC) is active, or if the target is an excluded/no-op stub executable.
- **Safe Staging (`StubProcessManager`):** Verifies canonical path containment inside `%LOCALAPPDATA%\game-presence-emulator\stubs\` (`assertContainedPath`), hardlinks (`fs.link`) or copies (`EXDEV` fallback) `presence-stub.exe` to the target executable filename, launches with `shell: false`, binds `pid` to `SET_ACTIVITY`, and sweeps orphaned PIDs cleanly on boot/shutdown.
