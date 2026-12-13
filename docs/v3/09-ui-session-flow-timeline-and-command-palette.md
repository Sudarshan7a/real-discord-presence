# Phase V3-09: Visual Session Flow Timeline & Command Palette v2

## 1. Scope & Non-Goals
- **In Scope:**
  - Upgrade the session flow engine with **opt-in human duration jitter (±15–25%)** inside `durationMinutesRange` and **auto-stepping slot counters** (e.g., `Act 1 -> Act 12`, `Floor 12-1 -> 12-3`, `Run 1/3 -> 3/3`).
  - Build the **Visual Session Flow Timeline** UI: horizontal interactive step chain with drag/reorder, per-step duration range controls, live progress bar, `Next Step` / `Skip` buttons, and 1-click loading of curated session flows from any of the 61 game packs.
  - Upgrade `Ctrl+K` into **Command Palette v2**: compound fuzzy search parsing `game + activity + modifier` (e.g., `genshin stygian dire`, `marathon cryo`, `val lotus comp`) plus instant actions (*Toggle Manual Lock*, *Yield to Native*, *Toggle AFK*, *Open Mini-Mode*).
- **Non-Goals:** Do not build the Live Detection HUD bar or Companion Mini-Mode window yet (Phase V3-10).

## 2. Exact File Delta
- **CREATE** `src/core/session-flow-engine.ts` (<240 LOC) — Deterministic/seeded jitter calculator, auto-stepping counter parser, and step scheduler.
- **CREATE** `src/renderer/components/session-flow-timeline.ts` (<270 LOC) — Horizontal timeline UI with `@formkit/auto-animate` step cards and drag-to-reorder.
- **CREATE** `src/renderer/components/command-palette-v2.ts` (<260 LOC) — Compound fuzzy scorer (`game + activity + slot`) + keyboard-only navigation (`ArrowUp/Down`, `Enter`, `Esc`).
- **CREATE** `tests/v3/flow-and-palette.test.ts` (<220 LOC) — Unit tests verifying jitter stays strictly within bounds, auto-stepping increments cleanly, and compound palette queries rank exact matches first.

## 3. Verification Gate
```bash
pnpm typecheck && pnpm test tests/v3/flow-and-palette.test.ts && pnpm build
```
