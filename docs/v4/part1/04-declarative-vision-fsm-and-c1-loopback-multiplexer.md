# Phase V4-04: Declarative C4 Vision FSM & C1 Loopback Telemetry Multiplexer

## 1. Objective & Scope
Connect the TypeScript runtime cleanly to the two highest-fidelity live channels:
1. **Declarative `C4` Vision FSM** (`src/v4/engines/c4-vision-fsm.ts`) + **`VisionSupervisor` v2** (`src/v4/vision-supervisor-v2.ts`) driving `sidecar/presence-vision-sidecar`.
2. **`C1` Loopback Telemetry Multiplexer** (`src/v4/engines/c1-multiplexer.ts`) supporting HTTP loopback servers (CS2/Dota 2 GSI), local client polling (Riot/LCU lockfile, StarCraft II `:6119`), local UDP listeners (F1 / Forza / Dirt / GT telemetry), and sidecar-proxied allowlisted official shared memory (`official_shm.rs`).

## 2. Target Files & LOC Budgets
- `src/v4/vision-supervisor-v2.ts` (< 260 LOC) — Spawns/restarts Rust sidecar with exponential crash backoff, streams NDJSON v2 profiles, supports offline `--replay-frame` invocation
- `src/v4/engines/c4-vision-fsm.ts` (< 240 LOC) — Translates `vision_tick` anchor/OCR/emblem hits into debounced FSM transitions and `TelemetrySignal` emissions
- `src/v4/engines/c1-multiplexer.ts` (< 260 LOC) — Manages `C1` adapters bound strictly to `127.0.0.1`
- `src/v4/engines/c1-adapters/riot-lockfile.ts` (< 200 LOC) — Read-only Riot Client / LCU lockfile reader (`127.0.0.1` self-signed local HTTPS) for League/TFT/VALORANT presence metadata
- `src/v4/engines/c1-adapters/gsi-http-server.ts` (< 180 LOC) — `127.0.0.1` HTTP POST receiver for Valve Game State Integration (CS2, Dota 2)
- `src/v4/engines/c1-adapters/udp-telemetry.ts` (< 190 LOC) — `127.0.0.1` UDP datagram parser for F1 24/25/26, Forza Motorsport, BeamNG, Dirt/WRC
- `tests/v4/c4-vision-fsm-and-c1-mux.test.ts` — Replay + loopback socket tests

## 3. Security & Invariant Enforcement
- **Strict Loopback Binding:** Every HTTP and UDP server inside `c1-multiplexer.ts` MUST bind explicitly to `'127.0.0.1'` (never `'0.0.0.0'`).
- **Zero Sidecar Idle Footprint:** `VisionSupervisor` v2 keeps the Rust sidecar **terminated (`0 MB` RAM)** whenever the active game dossier does not declare `C4` or `official_shm`, or when no supported game is running.
- **Riot Lockfile Read-Only Guarantee:** Opens `%LOCALAPPDATA%\Riot Games\Riot Client\Config\lockfile` strictly read-only (`'r'`), queries only local session/chat-presence endpoints on `127.0.0.1:<port>`, and never invokes game-modifying endpoints or touches Vanguard.
- **Vision FSM Anti-Noise Rules:**
  - Anchor activation requires `N >= 2` consecutive matching ticks (configurable per state).
  - OCR outputs pass through dossier-defined fuzzy dictionary normalization (Levenshtein distance `<= 2`) to eliminate `0/O`, `1/I/l`, `5/S` OCR artifacts.

## 4. Verification Gate
```powershell
pnpm run audit:safety
pnpm typecheck
pnpm test tests/v4/c4-vision-fsm-and-c1-mux.test.ts
```
**Acceptance Criteria:**
- GSI loopback server rejects non-loopback requests and parses CS2/Dota 2 JSON payloads into normalized `C1` signals.
- Vision FSM transitions cleanly from `menu` -> `loading` -> `in_match` using synthetic `vision_tick` streams without flicker.
