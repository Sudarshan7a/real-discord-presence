# Phase V4-11: 63-Game Offline Replay Matrix, Safety Audit v4 & v4.0.0 Ship Gate

## 1. Objective & Scope
Execute the final production verification and release pipeline for **v4.0.0**:
1. Run the **63-Game Offline Replay Matrix** (`pnpm run test:replays`) verifying every compiled dossier end-to-end through `TelemetryBus` -> `FusionOrchestrator` -> `PrestigeGate` -> `PrestigeCopyCompiler`.
2. Harden **Safety Audit v4** across all TypeScript, Electron, build scripts, and Rust crates (`sidecar/presence-vision-sidecar`).
3. Run the **Live Discord Desktop Integration Smoke Test** against an active Windows Discord Desktop client (`\\.\pipe\discord-ipc-0`).
4. Build and verify the packaged Windows installer/portable artifact via `electron-builder` + `pnpm`.

## 2. Target Files & Scripts
- `scripts/run-replay-matrix.ts` (< 220 LOC) — Executes `>= 126` deterministic replay traces (at least 2 per game across all 63 titles: 1 Prestige-promoted, 1 Prestige-suppressed / edge transition) and emits `logs/v4-replay-matrix-report.json`
- `scripts/live-discord-smoke-v4.mjs` (< 180 LOC) — Connects to live `discord-ipc-0`, publishes a compiled V4 prestige payload, validates `SET_ACTIVITY` `evt !== 'ERROR'`, waits 5s, clears cleanly, and writes `logs/v4-live-smoke.json`
- `package.json` — Add `"test:replays": "tsx scripts/run-replay-matrix.ts"` and `"release:verify:v4"` chained gate

## 3. Final v4.0.0 Release Gate Checklist
Run all commands sequentially; every single command must exit `0`:

```powershell
# 1. Static safety & zero-intrusion audit
pnpm run audit:safety

# 2. Dossier & pack validation (all 63 titles)
pnpm run compile:dossiers
pnpm run validate:packs

# 3. Rust sidecar release build & tests
cargo test --manifest-path sidecar/presence-vision-sidecar/Cargo.toml
cargo build --release --manifest-path sidecar/presence-vision-sidecar/Cargo.toml

# 4. Strict TypeScript check (main, core, preload, renderer)
pnpm typecheck

# 5. Full Vitest suite + 63-game offline replay matrix
pnpm test
pnpm run test:replays

# 6. Production bundle & Electron packaging
pnpm build
pnpm run dist:win

# 7. Live Discord Desktop smoke test (requires Discord Desktop running)
node scripts/live-discord-smoke-v4.mjs
```

## 4. Ship Sign-Off Criteria
- `logs/v4-replay-matrix-report.json`: `63/63` games passed, `0` schema failures, `0` Discord field bound violations, `0` `soloLocked` leaks.
- `audit:safety`: `0` violations across TS and Rust.
- Memory/CPU budget verified on Windows (RTX 3070 Ti / i7-12th Gen baseline): `0 MB` Vision sidecar RAM when idle; `< 1.5%` CPU during active `1 Hz` WGC anchor polling.
- Packaged Windows artifact bundles `presence-vision-sidecar.exe` cleanly under `resources/sidecar/` and launches with zero console windows.
