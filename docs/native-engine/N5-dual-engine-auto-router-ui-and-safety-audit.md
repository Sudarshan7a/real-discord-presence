# Phase N5: Dual-Engine Auto-Router, Studio UI Controls & `audit:safety` Hardening

## 1. Objective & Scope
Unify **Engine B (Console Bridge)**, **Engine A (Win32 GUI Stub + PE Stamp + Steam `.acf`)**, and **IPC-Only fallback** behind one intelligent `DualEngineRouter`, build polished matte-dark Studio UI controls (strict CSP, `tabular-nums`), and harden `scripts/audit-safety.mjs` to enforce every security invariant automatically.

## 2. Target Files & LOC Budgets
- `src/core/dual-engine-router.ts` (< 200 LOC) — Auto-routing decision engine wired into `ActivityLifecycleManager`
- `src/shared/ipc-contract.ts` (update) — Add typed channels: `native:getState`, `native:setMode`, `native:copyBridgeSnippet`, `native:clearStubCache`, `native:cleanupSteamAcf`, `native:setAllowSteamAcf`, `native:stateChanged`
- `electron/main/ipc-native-handlers.ts` (< 190 LOC) — Zod-validated IPC handlers
- `src/renderer/components/native-detection-panel.tsx` (< 260 LOC) — Driver selector, live telemetry pill, 1-click Copy Console Bridge, cache & `.acf` cleanup actions, multi-Discord pipe warning banner
- `scripts/audit-safety.mjs` (update) — Extended automated security rules for Engine A & Engine B
- `tests/native/dual-engine-router.test.ts` (< 200 LOC) — Routing precedence, fallback, and safety audit tests

## 3. `DualEngineRouter` Auto-Routing Policy (`mode === 'auto'`)
1. **Real Game Running:** Always yield immediately to the real game PID + V4 live detectors (`0` stubs spawned).
2. **Engine B Connected:** If Discord Desktop's DevTools Console is linked via `ws://127.0.0.1`, route **all** games through Engine B (`< 50ms` switching, 100% catalog coverage including *Marathon* and *VALORANT*).
3. **Engine A Eligible:** If Engine B is disconnected AND `StubSafetyPolicy.evaluate()` returns `allowed: true`, route through Engine A (Win32 GUI stub + PE stamp, or opt-in Steam `.acf`).
4. **IPC-Only Fallback:** Otherwise publish Rich Presence cleanly over `HardenedDiscordIpc` with a transparent UI status pill explaining why native detection paused.

## 4. Studio UI Specifications (`native-detection-panel.tsx`)
- **Mode Selector:** Segmented control — `Auto` (default) | `Console Bridge` | `Win32 GUI Stub` | `IPC Only`.
- **Live Status Pill (`font-variant-numeric: tabular-nums`):**
  - `Engine B · Linked (127.0.0.1:23210)`
  - `Engine A · PID 14820 · Warming up 01:12 / 02:00` -> `Engine A · PID 14820 · History Eligible 02:34`
  - `IPC Only · Anti-Cheat Active (Vanguard)`
- **Quick Actions:** `Copy Console Bridge Snippet` (with 1.5s copied confirmation), `Clear Stub Cache`, and (when opt-in `.acf` is enabled) `Clean Up Managed .acf`.
- **Multi-Discord Warning Banner:** Shown whenever `discoverDiscordPipes().length > 1` (*"Multiple Discord Desktop clients detected — Engine A process detection is visible to all running Discord accounts on Windows."*).
- **Strict CSP:** Zero `innerHTML` / `dangerouslySetInnerHTML`, zero remote fonts/scripts.

## 5. `scripts/audit-safety.mjs` Extensions
Fail CI immediately on any violation:
1. Scan `sidecar/presence-stub-gui/src/` for banned memory/network/hook/registry APIs (`ReadProcessMemory`, `WriteProcessMemory`, `OpenProcess`, `TcpStream`, `UdpSocket`, `reqwest`, `SetWindowsHookEx`).
2. Assert `console-bridge-server.ts` binds only to `'127.0.0.1'`, checks `Origin` allowlist, checks `Host`, and validates session `token`.
3. Assert `win32-stub-driver.ts` never passes `shell: true`, never uses `fs.link`, and enforces `<stubsRoot>` containment.
4. Forbid any Discord user token extraction (`Local Storage/leveldb`, `Authorization` scraping) or `/quests/` API calls anywhere in the repo.

## 6. Automated Verification Gate
```powershell
pnpm run audit:safety
pnpm typecheck
pnpm run typecheck:renderer
pnpm test
```

## 7. HARD STOP — YOUR TURN TO TEST (Full 10-Game Gauntlet)
After automated checks pass, **STOP IMMEDIATELY** and guide the user through the **10-Game Gauntlet**:
1. Run through all 10 starter games in order inside the Electron UI:
   `Genshin Impact -> Zenless Zone Zero -> Wuthering Waves -> Honkai: Star Rail -> Rocket League -> Cyberpunk 2077 -> Fortnite -> Counter-Strike 2 -> Marathon -> VALORANT -> Stop`
2. Test first in **Engine A (Win32 GUI Stub)** mode (confirming games 1–8 detect natively, *Marathon* handles `.acf`/fallback, *VALORANT* blocks cleanly under Vanguard), then link **Engine B (Console Bridge)** in **Auto** mode and verify instant `< 50ms` switching across all 10 titles.
3. Confirm: zero leftover processes in Task Manager, zero duplicate Discord profile cards, and clean `"Last played"` updates.
4. Reply: **"N5 PASS — proceed to Phase N6."**
