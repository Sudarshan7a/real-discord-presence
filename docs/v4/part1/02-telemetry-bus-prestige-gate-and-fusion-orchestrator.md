# Phase V4-02: Telemetry Event Bus, Prestige Gate & Multi-Channel Fusion Orchestrator

## 1. Objective & Scope
Build the central intelligence core that ingests heterogeneous signals from Channels `C1`–`C6`, resolves conflicts deterministically, enforces **High-Elo / Endgame Prestige Filtering**, and outputs a single clean `NormalizedActivitySnapshot` for `PrestigeCopyCompiler`.

## 2. Target Files & LOC Budgets
- `src/v4/telemetry-types.ts` (< 200 LOC) — `TelemetrySignal`, `ChannelConfidence`, `FusedGameState`, `PrestigeVerdict`
- `src/v4/telemetry-bus.ts` (< 180 LOC) — Typed ring-buffered pub/sub bus (`maxHistory = 250` for Live Signal Inspector) with debouncing and stale-signal TTL expiry
- `src/v4/prestige-gate.ts` (< 220 LOC) — Evaluates dossier `prestigeGates[]`; suppresses mid/low-elo rank tags and routine casual states while promoting verifiable high-elo/endgame milestones
- `src/v4/fusion-orchestrator.ts` (< 280 LOC) — Merges `C1`..`C6` signals using strict authority precedence, hysteresis timers, and mode transitions
- `tests/v4/fusion-and-prestige-gate.test.ts` — Deterministic unit tests for conflict resolution, TTL decay, and prestige gating

## 3. Channel Authority Precedence & Hysteresis
When multiple channels report overlapping fields (e.g., `mode`, `map`, `rankTier`, `floor`, `score`), resolve strictly by:
1. **`C1` (Local API / GSI / Official SHM / UDP)** — Authority weight `1.00` (ground truth)
2. **`C5` (Mod Bridge `.status.json`)** — Authority weight `0.92`
3. **`C2` (Non-Locking Log Tailer)** — Authority weight `0.85`
4. **`C3` (Save / Replay File Watcher)** — Authority weight `0.80`
5. **`C4` (Rust WGC Vision FSM)** — Authority weight `0.75` (requires 2-frame debounce or burst OCR vote)
6. **`C6` (Rate-Limited Public Ladder API)** — Authority weight `0.70` (enrichment only: peak/current rank, Elo, rating)

**Anti-Flicker Rules:**
- Minimum state dwell time: `3000ms` (except hard match-end or process-exit transitions).
- Discord IPC publish throttle: minimum `4000ms` between `SET_ACTIVITY` updates (with immediate publish on mode change).
- Stale signal expiry: each signal declares `ttlMs`; expired signals drop back to the next highest valid channel or safe generic state (`In Menus` / `In Match`).

## 4. High-Elo / Endgame Prestige Gate Logic
The Prestige Gate enforces the user's core design rule—**never pollute Rich Presence with mid/low-elo rank badges or trivial farm copy**:
- **Competitive Titles:** Promote rank/lobby copy ONLY when verified `>=` the dossier's high-elo threshold (e.g., VALORANT `Ascendant 1+` / `Immortal+` / `Radiant`, CS2 `FACEIT Level 9–10` or `Premier 20,000+`, LoL `Master+`, Overwatch 2 `Grandmaster+`, Apex `Master/Predator`, Rocket League `Grand Champion+`). Below threshold, show clean tactical context (e.g., `Competitive · Ascent · 8-6`) without displaying low/mid rank strings.
- **Gacha & ARPG Endgame:** Promote endgame banners ONLY for genuine pinnacle modes (e.g., Genshin `Spiral Abyss Floor 12` / `Imaginarium Theater Visionary` / `Stygian Onslaught`, WuWa `Tower of Adversity Overdrive` / `Whimpering Wastes`, ZZZ `Shiyu Defense Critical 7` / `Deadly Assault 9★`, PoE2 `T15+ Pinnacle Bosses`). Routine dailies/open-world stay clean and understated.

## 5. Verification Gate
```powershell
pnpm run audit:safety
pnpm typecheck
pnpm test tests/v4/fusion-and-prestige-gate.test.ts
```
**Acceptance Criteria:**
- `C1` overrides `C4` cleanly when both emit `map`, while `C4` still contributes non-overlapping fields (`lobbyAvgRank`).
- Low/mid-elo inputs (e.g., Gold 2, Premier 11,000, Floor 9) are cleanly suppressed by `PrestigeGate` with `verdict.suppressed = true` and logged to the Signal Inspector ring buffer.
