# Universal Discord Game Presence Emulator — Dual-Engine Native Detection Plan (`N0`–`N6`)

> **Execution Model:** Implement strictly **one phase at a time** in order (`N0` -> `N6`). Never begin phase `N+1` until all automated checks exit `0` AND the human confirms `PASS` on that phase's **HARD STOP** live Windows/Discord verification checklist.

---

## 1. Master Architecture Context (2026 Discord Detection Mechanics)

1. **Two Separate Pipelines:** Local Discord IPC (`\\.\pipe\discord-ipc-0..9` -> `SET_ACTIVITY`) updates only the ephemeral live Rich Presence card and **never** populates Discord's internal `RunningGameStore`, Registered Games, or `"Last played"` Activity History—even when passing `args.pid`.
2. **Why Windowless Stubs & Hardlinks Fail:**
   - A headless process blocking on `stdin.read()` without a Win32 `HWND` or message pump is frequently ignored by `discord_utils`.
   - NTFS hardlinks fail across drives (`D:` -> `C:`) and trigger permission/SmartScreen failures; always **copy** the ~150 KB template binary lazily into `%LOCALAPPDATA%\game-presence-emulator\stubs\...` with an LRU cache.
   - Windows Process Monitor / Task Manager and heuristics inspect PE `VERSIONINFO` metadata (`ProductName`, `FileDescription`, `OriginalFilename`); stamp copies in pure TypeScript using `resedit` + `pe-library`.
   - Over 50% of Discord's 2026 detectable catalog (e.g., *Marathon*) ships with `executables: []` and instead relies on local Steam `appmanifest_<steamAppId>.acf` + `steamapps\common\<installdir>\` pairing.
3. **Dual-Engine Strategy:**
   - **Engine B (Console Loopback Bridge — Primary for 100% of Games & `< 50ms` Switching):** Electron hosts a hardened loopback WebSocket server on `ws://127.0.0.1:23210` (fallback `43210`, avoiding WSL2 reserved blocks). Discord Desktop's CSP explicitly allows `127.0.0.1:*`. A DevTools Console snippet resolves `RunningGameStore` via `displayName` and `FluxDispatcher` via `_waitQueue`/`flushWaitQueue`, patches **all 6** `RunningGameStore` getters, and dispatches `RUNNING_GAMES_CHANGE` + `LOCAL_ACTIVITY_UPDATE`.
   - **Engine A (Upgraded Single-Template Rust Win32 GUI Stub + PE Stamp + Steam `.acf`):** One ~150–250 KB Rust Win32 GUI binary (`presence-stub-gui.exe`) with a real `HWND` (`WS_EX_NOACTIVATE`, `SW_SHOWMINNOACTIVE`), `GetMessageW` message pump, background `stdin` crash watcher, `resedit` PE stamping, and optional Steam `.acf` staging.
4. **Hard Safety & Tooling Invariants:**
   - Always use **`pnpm`** (never `npm`), TypeScript `strict: true`, Zod validation, `shell: false`, strict CSP (zero unsafe `innerHTML`), and `< 300 LOC` per module.
   - Strict UAC elevation parity (run both Electron and Discord Desktop non-elevated).
   - Never spawn a fake stub for an active kernel anti-cheat game (e.g., *VALORANT* while `vgc` / Vanguard is running).
   - Never use stubs or console scripts to farm Discord Quests or inflate Game Time badges; zero Discord token or Quest API access anywhere in the codebase.

---

## 2. Copy-Paste Kickoff Prompt for Your AI Coding Agent

```text
EXECUTION PROTOCOL — MANDATORY HUMAN-IN-THE-LOOP GATES:
1. Read docs/native-engine/README.md first, then implement strictly ONE phase at a time in order: N0 -> N1 -> N2 -> N3 -> N4 -> N5 -> N6.
2. Always use pnpm (never npm). Keep all source files modular (< 300 LOC), strict TypeScript, shell: false, and pass `pnpm run audit:safety`, `pnpm typecheck`, and `pnpm test` before pausing.
3. HARD STOP RULE: After finishing a phase and passing all automated checks, STOP IMMEDIATELY. Do NOT begin the next phase.
4. At every Hard Stop, output a concise "YOUR TURN TO TEST" checklist with:
   - Exact commands or clicks for me to run on Windows / Discord Desktop
   - Exact expected output (what "PASS" looks like)
   - Specific questions asking me to paste back what I saw (e.g., Task Manager path, Discord Console output, Registered Games green banner)
5. Wait for my explicit confirmation ("N<x> PASS — proceed to Phase N<x+1>") or bug report before modifying any files for the next phase. If my test fails, diagnose and fix the current phase first and re-test until it passes.

Start now with Phase N0: docs/native-engine/N0-live-diagnostics-and-starter10-manifest.md
```

---

## 3. Phase Execution Checklist

| Phase | Specification File | Core Deliverable | Human Hard Stop | Status |
| --- | --- | --- | --- | --- |
| **N0** | `docs/native-engine/N0-live-diagnostics-and-starter10-manifest.md` | Curated 10-game starter manifest + `pnpm run diag:native` CLI | Run `diag:native`, verify Discord privacy & UAC parity | [ ] |
| **N1** | `docs/native-engine/N1-native-detection-driver-and-lifecycle-manager.md` | `NativeDetectionDriver` interface, Zod schemas, `ActivityLifecycleManager` | Verify automated lifecycle & switch tests pass | [ ] |
| **N2** | `docs/native-engine/N2-console-loopback-bridge-engine-b.md` | Engine B: Hardened `127.0.0.1` WS server + 6-getter DevTools snippet | Paste snippet into Discord Console & live-switch games | [ ] |
| **N3** | `docs/native-engine/N3-win32-gui-stub-and-pe-stamper-engine-a.md` | Engine A: Rust Win32 GUI stub (`HWND`) + `resedit` PE stamper + LRU cache | Stop Bridge; verify native Registered Games + `"Last played"` | [ ] |
| **N4** | `docs/native-engine/N4-steam-acf-stager-and-anticheat-safety-policy.md` | Opt-in Steam `.acf` stager (*Marathon*) + `StubSafetyPolicy` (*VALORANT*) | Verify Vanguard block + `.acf` staging & cleanup | [ ] |
| **N5** | `docs/native-engine/N5-dual-engine-auto-router-ui-and-safety-audit.md` | Dual-Engine Auto-Router, Studio UI controls, `audit:safety` hardening | Run full 10-game gauntlet across Engine A & Engine B | [ ] |
| **N6** | `docs/native-engine/N6-scale-to-63-flagships-and-full-catalog.md` | Weekly catalog sync, smart exe scorer (63+ flagships), release bundle | Run full release gate + test 3 games beyond starter 10 | [ ] |
