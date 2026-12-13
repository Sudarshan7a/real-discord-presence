# Phase V3-05: Cluster A — Official Local APIs, GSI & UDP Telemetry (6 Games)

## 1. Scope & Non-Goals
- **In Scope:**
  - Implement pure-Node.js **Cluster A** (`A_LOCAL_API`, `confidence = 1.0`) detector plugins for the 6 games with official localhost HTTP/HTTPS/UDP telemetry:
    1. **Counter-Strike 2** (Valve GSI HTTP POST)
    2. **Dota 2** (Valve GSI HTTP POST)
    3. **League of Legends** (Riot Live Client Data API `https://127.0.0.1:2999/liveclientdata/allgamedata`)
    4. **War Thunder** (`http://127.0.0.1:8111/indicators`, `/state`, `/mission.json`)
    5. **Forza Horizon 6** (Forza Data Out UDP `127.0.0.1:8001`)
    6. **BeamNG.drive** (OutGauge / MotionSim UDP `4444` or `63392`)
  - Include a safe 1-click `.cfg` generator helper for Valve GSI (`gamestate_integration_gpe.cfg`) and a Microsoft Store UWP loopback exemption check/helper for Forza Horizon 6.
- **Non-Goals:** Do not implement log tailers (Phase V3-06), mod bridges (Phase V3-07), or screen capture (Milestone 5).

## 2. Exact File Delta
- **CREATE** `src/detectors/cluster-a/valve-gsi-detector.ts` (<260 LOC) — Localhost HTTP server (`127.0.0.1:3713`) parsing CS2 (map, mode, CT/T score, K/D/A) and Dota 2 (hero, match time, K/D/A, game state) + `.cfg` file installer.
- **CREATE** `src/detectors/cluster-a/lol-live-client-detector.ts` (<220 LOC) — Polls `https://127.0.0.1:2999/liveclientdata/allgamedata` with a scoped local-only TLS agent (never disabling TLS globally).
- **CREATE** `src/detectors/cluster-a/war-thunder-detector.ts` (<200 LOC) — Polls `127.0.0.1:8111/indicators`, `/state`, and `/mission.json` for own vehicle, altitude, IAS/Mach, and mission state.
- **CREATE** `src/detectors/cluster-a/udp-telemetry-detector.ts` (<250 LOC) — `node:dgram` UDP listeners parsing Forza Data Out binary packets (`127.0.0.1:8001`) and BeamNG OutGauge packets (`4444`/`63392`).
- **CREATE** `src/detectors/cluster-a/index.ts` (<90 LOC) — Registers all 6 Cluster A `DetectorPlugin` instances.
- **CREATE** `tests/v3/cluster-a.test.ts` (<280 LOC) — Local mock HTTP/HTTPS/UDP fixtures verifying accurate `DetectedGameState` emissions for all 6 games.

## 3. Anti-Cheat & Security Invariants
- **War Thunder Restriction:** STRICTLY poll only `/indicators`, `/state`, and `/mission.json` for self-status. NEVER query `/map_obj.json` or compute enemy coordinates, radar alerts, or tactical coaching hints.
- **TLS Scoping:** Only allow self-signed TLS on the dedicated `127.0.0.1:2999` Riot Live Client request agent; never set `NODE_TLS_REJECT_UNAUTHORIZED=0`.
- **Localhost Binding:** All HTTP/UDP listeners must bind strictly to `127.0.0.1`, never `0.0.0.0`.

## 4. Verification Gate
```bash
pnpm typecheck && pnpm test tests/v3/cluster-a.test.ts
```
