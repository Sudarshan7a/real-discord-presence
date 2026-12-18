# Universal Discord Game Presence Emulator — V4 Deep Intelligence Master Specification

> **Execution Model:** Implement strictly **one phase at a time** in numerical order (`V4-00` -> `V4-11`). Do not start phase `N+1` until every command in phase `N`'s Verification Gate exits `0`.

## Stack & Non-Negotiable Safety Invariants
- **Runtime:** Electron + TypeScript (`strict: true`) + `pnpm` (never `npm`) + `esbuild` + `zod` + `vitest`
- **Native Sidecar:** Isolated Rust Cargo workspace (`sidecar/presence-vision-sidecar`)
- **Zero Intrusion:** No `ReadProcessMemory`, `OpenProcess` memory reads, DLL injection, hooks, or kernel/anti-cheat interference
- **Transport:** Official local Discord IPC named pipes only (`\\.\pipe\discord-ipc-0..9`); local loopback `127.0.0.1` only for `C1` telemetry
- **File I/O:** Strictly non-locking read-only (`'r'`) opens on logs, saves, and replays
- **UI & Modularity:** Strict CSP (zero unsafe `innerHTML`), modular source files (`< 300 LOC` target per module)
- **High-Elo / Endgame Focus:** Prestige Gate filters out mid/low-elo and trivial menu clutter; only verifiable high-skill or endgame milestones promote to prestige Rich Presence copy.

## Phase Execution Checklist

| Phase | Specification File | Core Deliverable | Status |
|---|---|---|---|
| **V4-00** | `docs/v4/00-rea-toolchain-safety-contract-and-dossier-compiler.md` | `morluto/rea` offline playbook runner, Safety Contract v4, Dossier Zod schema & compiler | [ ] |
| **V4-01** | `docs/v4/01-rust-vision-sidecar-v2-wgc-ocr-and-emblem-matcher.md` | Rust WGC Vision Sidecar v2 (pixel anchors, burst OCR, HSV masking, 16x16 HSV/dHash emblem matcher) | [ ] |
| **V4-02** | `docs/v4/02-telemetry-bus-prestige-gate-and-fusion-orchestrator.md` | Typed Telemetry Event Bus, Prestige Gate evaluator, Multi-Channel Fusion Orchestrator | [ ] |
| **V4-03** | `docs/v4/03-declarative-log-save-bridge-and-ladder-engines.md` | Declarative engines for `C2` (Log FSM), `C3` (Save/Replay Watcher), `C5` (Mod Bridge), `C6` (Public Ladder APIs) | [ ] |
| **V4-04** | `docs/v4/04-declarative-vision-fsm-and-c1-loopback-multiplexer.md` | Declarative `C4` Vision FSM, `C1` Loopback Multiplexer (Riot/LCU, SC2, F1 UDP), `VisionSupervisor` v2 | [ ] |
| **V4-05** | `docs/v4/05-flagship-deep-intelligence-valorant-and-gacha-endgame.md` | 5 Flagships: VALORANT (Lockfile + 10-card Asc/Imm lobby) + Genshin, WuWa, ZZZ, HSR v4.7+ | [ ] |
| **V4-06** | `docs/v4/06-competitive-shooters-hero-shooters-and-mobas-batch.md` | 20-Game Batch: Competitive Shooters, Hero Shooters, MOBAs & Strategy (`C1` + `C4`/`C2`/`C3`/`C6`) | [ ] |
| **V4-07** | `docs/v4/07-arpg-extraction-tactical-and-coop-batch.md` | 15-Game Batch: ARPGs, Boss-Rush, Extraction, Tactical & High-Stakes Co-op | [ ] |
| **V4-08** | `docs/v4/08-mmos-sandbox-fighting-simracing-and-indies-batch.md` | 23-Game Batch: MMOs, Sandbox, Fighting, Sim-Racing (`official_shm.rs`) & High-Skill Indies (63 total) | [ ] |
| **V4-09** | `docs/v4/09-prestige-copy-compiler-and-pack-templates.md` | `PrestigeCopyCompiler`, Discord field clamping, `soloLocked`, `SavedGameSchema` normalization across 63 packs | [ ] |
| **V4-10** | `docs/v4/10-live-signal-inspector-and-calibration-studio-v2.md` | Live Signal Inspector drawer, Calibration Studio v2 frame tester, typed IPC extensions | [ ] |
| **V4-11** | `docs/v4/11-offline-replay-matrix-safety-audit-v4-and-release.md` | 63-game offline replay harness (`pnpm run test:replays`), Safety Audit v4, live smoke test, `v4.0.0` gate | [ ] |

## Universal Per-Phase Gate Commands
```powershell
pnpm run audit:safety
pnpm run validate:packs
pnpm typecheck
pnpm test
```
