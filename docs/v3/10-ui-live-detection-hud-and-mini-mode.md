# Phase V3-10: Live Detection HUD Bar & Companion Mini-Mode (`360 x 210`)

## 1. Scope & Non-Goals
- **In Scope:**
  - Build the **Live Detection Control Bar** mounted at the top of the Center Stage:
    - Active Cluster Badge (`Local API`, `Log Tail`, `Bridge`, `Vision OCR`, `Manual`) + live confidence/confirmation state (`Confirming 1/2...`, `Live`, `Focus Grace 90s`).
    - 1-Click **Manual Lock** toggle (`MANUAL_LOCK`, Priority 0).
    - Per-game **Yield to Native RPC** toggle (`NATIVE_YIELD`, Priority 1) with an inline note explaining that yielding preserves official Discord Join buttons, Quests credit, and Checkpoint stats.
    - Non-intrusive `"Detected: <Activity> — Apply?"` toast whenever a detector emits a state while `MANUAL_LOCK` is enabled.
  - Build **Companion Mini-Mode (`360 x 210`)**:
    - Frameless/compact Electron window mode with optional **Always on Top** pin, remembered window position, live elapsed timer (`tabular-nums`), 1-click activity/slot switcher, `Next Flow Step`, `Quick-AFK`, `Expand to Full App`, and `Turn Off`.
- **Non-Goals:** Do not implement the Rust vision sidecar yet (Milestone 5).

## 2. Exact File Delta
- **CREATE** `src/renderer/components/live-detection-bar.ts` (<240 LOC) — Cluster badge, Manual Lock, Yield to Native toggle, elevation mismatch warning pill, and Manual Lock suggestion toast.
- **CREATE** `src/renderer/components/mini-mode-view.ts` (<220 LOC) — Compact `360 x 210` HUD view.
- **MODIFY** `electron/main.ts` — Add Mini-Mode window resize/bounds persistence, `setAlwaysOnTop`, and IPC toggle handler.
- **MODIFY** `src/shared/ipc-contract.ts` — Add `window:setMiniMode`, `window:setAlwaysOnTop`, and `arbitrator:applySuggestion`.

## 3. Edge Cases & UX Rules
- Always clamp saved Mini-Mode coordinates to currently connected displays via `screen.getDisplayMatching()` so unplugging a second monitor never strands the window off-screen.
- Restoring from Mini-Mode returns the exact prior full-window dimensions and maximized state.

## 4. Verification Gate
```bash
pnpm typecheck && pnpm build && pnpm start
```
*(Verify Mini-Mode toggle `360 x 210`, Always-on-Top persistence, Manual Lock toast apply/dismiss, and Yield to Native RPC clearing custom presence.)*
