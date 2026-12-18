# Phase V4-10: Live Signal Inspector & Calibration Studio v2 UI

## 1. Objective & Scope
Extend the matte-dark desktop studio UI with two precision diagnostic surfaces—zero boilerplate, tactile micro-interactions, `tabular-nums` live readouts, and strict CSP compliance:
1. **Live Signal Inspector Drawer:** Real-time stream of `C1`–`C6` signals, Fusion authority winners, Prestige Gate verdicts (promoted vs. suppressed with exact reason), and the compiled `SET_ACTIVITY` diff.
2. **Calibration Studio v2:** Live ROI & emblem matcher tester where users can load a screenshot or capture a live WGC frame to verify aspect-ratio projection (`16:9` / `16:10` / `21:9`), preview HSV masks, inspect raw vs. normalized OCR strings, and fine-tune per-game ROI offsets.

## 2. Target Files & LOC Budgets
- `src/shared/ipc-contract.ts` (update) — Add typed V4 channels:
  - `v4:inspector:subscribe` / `v4:inspector:snapshot`
  - `v4:calibration:captureFrame` / `v4:calibration:testPng` / `v4:calibration:saveOffsets`
  - `v4:prestige:setPolicy` (`'strict' | 'balanced' | 'off'`)
- `electron/main/ipc-v4-handlers.ts` (< 240 LOC) — Zod-validated handlers wired to `TelemetryBus`, `FusionOrchestrator`, and `VisionSupervisor` v2
- `src/renderer/components/live-signal-inspector.tsx` (< 260 LOC) — Channel badges (`C1`..`C6`), ring-buffer timeline, Prestige Gate status pill, copyable sanitized diagnostic JSON export
- `src/renderer/components/calibration-studio-v2.tsx` (< 280 LOC) — Canvas ROI overlay (normalized coordinates), HSV mask preview toggle, emblem similarity readout (`dHash` + `HSV`), 1-click GSI/mod-bridge setup helper
- `tests/v4/ipc-v4-contract.test.ts` — IPC schema & sanitization tests

## 3. UI & Security Constraints
- **Strict CSP:** No `dangerouslySetInnerHTML`, no `innerHTML`, no remote image URLs in calibration canvas (use local `data:image/png;base64,...` from sanitized Rust PNG buffers only).
- **Zero-Clutter Default:** Live Signal Inspector stays collapsed in a sleek side drawer until toggled (`Ctrl+Shift+I` or Inspector pill), keeping the primary Activity Stage focused and uncluttered.
- **Privacy Redaction:** Diagnostic export strips local Windows usernames (`C:\Users\<REDACTED>\...`), Riot lockfile passwords, and API keys automatically.

## 4. Verification Gate
```powershell
pnpm run audit:safety
pnpm typecheck
pnpm run typecheck:renderer
pnpm test tests/v4/ipc-v4-contract.test.ts
```
