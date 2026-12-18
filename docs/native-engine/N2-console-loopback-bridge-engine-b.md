# Phase N2: Engine B — Electron <-> Discord Console Loopback Bridge (`ws://127.0.0.1`)

## 1. Objective & Scope
Implement **Engine B**, linking your Electron app directly to official Discord Desktop's DevTools Console over a hardened loopback WebSocket server (`ws://127.0.0.1:23210`, fallback `43210`). Engine B provides `< 50ms` instant switching across **100% of titles**—including 2026 empty-`executables[]` titles (*Marathon*) and Vanguard-guarded titles (*VALORANT*)—without touching Discord binaries or disk stubs.

## 2. Dependencies (Use `pnpm` Only)
```powershell
pnpm add ws
pnpm add -D @types/ws
```

## 3. Target Files & LOC Budgets
- `src/core/console-bridge-server.ts` (< 240 LOC) — Hardened `127.0.0.1` WebSocket server with port fallback (`23210` -> `43210`), strict upgrade validation, and replay cache
- `src/core/console-bridge-driver.ts` (< 180 LOC) — Implements `NativeDetectionDriver` over `ConsoleBridgeServer`
- `src/core/console-snippet-generator.ts` (< 180 LOC) — Generates the ready-to-paste 2026 Discord DevTools Console script pre-filled with active `port` and per-launch `token`
- `electron/main/ipc-bridge-handlers.ts` (< 120 LOC) — Minimal typed IPC handlers (`bridge:getSnippet`, `bridge:getStatus`) + temporary **Copy Console Bridge Snippet** button & status badge in renderer
- `tests/native/console-bridge.test.ts` (< 220 LOC) — Security rejection tests (bad Origin, bad Host, bad Token), replay cache on reconnect, and `SET_STATE`/`CLEAR` protocol tests

## 4. Loopback Security Hardening (`console-bridge-server.ts`)
Every WebSocket `upgrade` request MUST pass all 4 checks before completing the handshake (otherwise `socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy()`):
1. **Strict Bind:** Server listens strictly on `'127.0.0.1'` (never `'0.0.0.0'`). Try port `23210`; if `EADDRINUSE`/`EACCES`, automatically fall back to `43210`.
2. **Origin Allowlist:** Accept ONLY `https://discord.com`, `https://ptb.discord.com`, or `https://canary.discord.com`.
3. **Host Pinning:** Accept ONLY `127.0.0.1:<activePort>`.
4. **Per-Launch Session Token:** Generate `crypto.randomBytes(24).toString('hex')` on app boot and verify `?token=<token>` via `crypto.timingSafeEqual`.
5. **Replay Cache:** Store `lastPayload` in memory; immediately send it to any newly authenticated Discord Console client so `Ctrl+R` reloads in Discord automatically re-sync the active game.

## 5. 2026 Console Snippet Invariants (`console-snippet-generator.ts`)
The generated JS snippet MUST:
- Avoid hardcoded minified Webpack export names (`.Ay`, `.h`, `.Bo`).
- Locate `RunningGameStore` via `c?.constructor?.displayName === "RunningGameStore" && typeof c.getRunningGames === "function"`.
- Locate `FluxDispatcher` via `typeof c.dispatch === "function" && typeof c.subscribe === "function" && (Array.isArray(c._waitQueue) || typeof c.__proto__?.flushWaitQueue === "function")`.
- Patch **all 6** 2026 `RunningGameStore` getters:
  1. `getRunningGames`
  2. `getGameForPID`
  3. `getVisibleGame`
  4. `getVisibleRunningGames`
  5. `getCandidateGames`
  6. `getRunningDiscordApplicationIds` (preserving `Set` vs `Array` return type)
- Dispatch `RUNNING_GAMES_CHANGE` (`{ removed, added, games }`) and `LOCAL_ACTIVITY_UPDATE` (`{ socketId: msg.game ? null : "gpe-console-bridge", pid, activity }`).
- Verify `data.bridgeId === "game-presence-emulator"` on every message.
- Expose `window.__gpeBridgeStop()` to cleanly close the socket, dispatch `removed`, and restore all 6 original getters.
- Auto-reconnect across `[23210, 43210]` every `2500ms` if Electron restarts.

## 6. Automated Verification Gate
```powershell
pnpm run audit:safety
pnpm typecheck
pnpm test tests/native/console-bridge.test.ts
```

## 7. HARD STOP — YOUR TURN TO TEST (Live Discord Console Verification)
After automated tests pass, **STOP IMMEDIATELY** and guide the user through:
1. **One-time DevTools setup (if not already done):** Right-click Discord in system tray -> **Quit Discord** -> add `"DANGEROUS_ENABLE_DEVTOOLS_ONLY_ENABLE_IF_YOU_KNOW_WHAT_YOURE_DOING": true` to `%APPDATA%\discord\settings.json` -> reopen Discord Desktop.
2. Launch the Electron app (`pnpm dev`) and click **Copy Console Bridge Snippet**.
3. In Discord Desktop, press `Ctrl + Shift + I` -> **Console** tab (type `allow pasting` if prompted) -> paste and press Enter.
4. **Verify:**
   - Console prints `[GPE Bridge] Linked to Electron on 127.0.0.1:23210` (or `43210`) and Electron shows **Console Bridge: Connected**.
   - Select **Genshin Impact** -> **User Settings -> Registered Games** turns green with **Genshin Impact**.
   - Switch to **Cyberpunk 2077**, then **Marathon**, then click **Stop** -> instant transitions, single merged profile card (no duplicates), clean clear on Stop.
5. Ask the user to paste any console log/errors or reply: **"N2 PASS — proceed to Phase N3."**
