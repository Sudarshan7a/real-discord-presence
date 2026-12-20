# Technical Postmortem Outline

**Working Title:** *Building a Zero-Intrusion Discord Game Presence Engine on Windows: WGC Pixel Anchors, Rust Sidecars, and Anti-Cheat Safety*

*This is a factual engineering outline for rewriting in your own voice (dev.to / Hashnode / personal blog).*

---

## 1. Why Naive Memory Reading / DLL Hooking Breaks Anti-Cheat — and the `C1`–`C6` Read-Only Pipeline

- **Core constraint:** Modern kernel anti-cheat systems treat `ReadProcessMemory`, `WriteProcessMemory`, `OpenProcess` handles on protected games, and DirectX/Vulkan hooks as hostile behavior.
- **Architectural response:** Partition detection into six strictly read-only channels (`C1`–`C6`) orchestrated by `src/v4/fusion-orchestrator.ts` and `src/v4/telemetry-bus.ts`:
  - `C1` — Local HTTP/WebSocket telemetry endpoints bound strictly to `127.0.0.1` (e.g., Valve GSI in `src/detectors/cluster-a/valve-gsi-detector.ts`).
  - `C2` — Read-only log, save, and replay parsers without file locking (`src/detectors/cluster-b/log-rule-profiles.ts`).
  - `C3` — Foreground window title observers (`src/detectors/cluster-c/window-title-detector.ts`).
  - `C4` — Vision state machine driven by normalized ROI pixel anchors (`src/v4/engines/c4-vision-fsm.ts`).
  - `C5` — Opt-in mod bridge over loopback (`src/v4/engines/c5-mod-bridge.ts`).
  - `C6` — Public read-only ladder/profile HTTP client (`src/v4/engines/c6-ladder-client.ts`).
- **Safety guarantee:** Every channel emits structured events into `PriorityArbitrator` (`src/core/priority-arbitrator.ts`) without touching game memory or locking game files.

## 2. Keeping `presence-vision-sidecar` Lightweight with `Windows.Graphics.Capture` & Deterministic Replay Tests

- **Source crate:** `sidecar/presence-vision-sidecar/` (managed from Node/Electron by `src/v4/vision-supervisor-v2.ts` and `src/detectors/cluster-d/vision-supervisor.ts`).
- **Why WGC + normalized ROI probes instead of OCR:**
  - Captures only the targeted window through OS-sanctioned `Windows.Graphics.Capture` (`sidecar/presence-vision-sidecar/src/capture.rs`, `d3d_roi_copy.rs`).
  - Checks small normalized ROI anchor definitions (`sidecar/presence-vision-sidecar/src/anchors/`) rather than running heavy full-frame inference.
  - Uses EcoQoS / process priority tuning (`sidecar/presence-vision-sidecar/src/eco_qos.rs`) and spawns on demand so idle footprint is `0 MB` RAM when no vision-enabled game is active.
- **Deterministic CI testing:**
  - `sidecar/presence-vision-sidecar/tests/vision_v2.rs` and `anchors_test.rs` validate pixel anchor logic offline via frame replay (`--replay-frame`), avoiding flaky live-game screenshots in CI.

## 3. Solving Discord's Ephemeral IPC Limitation with the Dual-Engine Router

- **The problem:** Discord Rich Presence IPC (`src/discord/ipc-client.ts`) is ephemeral and tied to a running process/pipe lifecycle.
- **Engine A (Win32 GUI Stub):**
  - Zero-dependency Rust crate `sidecar/presence-stub/` controlled by `src/core/stub-process-manager.ts` and `src/core/stub-coordinator.ts`.
  - Audited strictly to forbid `ReadProcessMemory`, `WriteProcessMemory`, `OpenProcess`, `TcpStream`, `UdpSocket`, `reqwest`, `RegSetValue`, and `SetWindowsHookEx`.
  - Suppressed whenever kernel anti-cheat is detected; requires `assertContainedPath` and `shell: false`.
- **Engine B (Hardened Loopback Bridge):**
  - `src/core/console-bridge-server.ts` and `src/core/console-bridge-driver.ts` listen strictly on `127.0.0.1` (never `0.0.0.0`).
  - Enforces `Origin`, `Host`, and per-session token verification before accepting frames.

## 4. Lessons Learned Auditing Discord Application IDs and Enforcing `audit:safety` in CI

- **Catalog integrity:** `src/games/discord-catalog.ts`, `src/shared/bundled-icons.ts`, and `src/generated/v4-dossiers.json` (63 compiled V4 dossiers, 61 curated flagship packs + 12 universal archetypes validated by `scripts/validate-packs.mjs`).
- **Automated safety enforcement:** `scripts/audit-safety.mjs` scans `src/`, `electron/`, and `sidecar/` on every build and blocks:
  - Win32 memory/injection APIs (`ReadProcessMemory`, `WriteProcessMemory`, `NtReadVirtualMemory`, `VirtualAllocEx`, `CreateRemoteThread`, `SetWindowsHookEx`, `LoadLibrary`).
  - Unsafe Electron flags (`nodeIntegration: true`, `contextIsolation: false`, `webSecurity: false`, `shell: true`, `eval`, `new Function`).
  - Renderer XSS vectors (`dangerouslySetInnerHTML`, `.innerHTML =`, `.outerHTML =`, external font CDNs).
  - Discord account-safety violations (`Local Storage/leveldb`, `discord.com/api/v*/quests`, hardcoded `mfa.` tokens).
  - Non-allowlisted shared memory mappings (only explicit official read-only mappings in `sidecar/presence-vision-sidecar/src/official_shm.rs`).
- **Key takeaway:** Static safety audits in CI turn "we promise not to be intrusive" into a verifiable build gate that catches regressions before a PR can merge.
