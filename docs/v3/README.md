# Universal Discord Game Presence Emulator — V3 Master Blueprint

This directory contains the 14-phase engineering specification suite for V3: a Windows desktop application built with **Electron**, **TypeScript (strict mode)**, **Zod**, **esbuild**, **`pnpm`**, native Windows Discord IPC (`\\.\pipe\discord-ipc-0..9`), and an optional Rust **Windows Graphics Capture (WGC) / OCR** vision sidecar.

## Architectural Pillars
- **3-Tier Composable Engine:** `%APPDATA%` User Overrides > 61 Late-2026 Curated Game Packs > 12 Universal Genre Archetypes (covering 19,000+ Discord detectable games).
- **7-Level Priority Arbitrator:** `MANUAL_LOCK` > `NATIVE_YIELD` > `DETECTOR_TIER_A` > `DETECTOR_TIER_B` > `DETECTOR_TIER_C` > `DETECTOR_TIER_D` > `SESSION_FLOW_FALLBACK`, with 90s focus-loss grace TTL and 15s trailing IPC coalescing.
- **Zero-Injection Anti-Cheat Compliance:** Strictly prohibits `ReadProcessMemory`, `OpenProcess(PROCESS_VM_READ)`, DLL injection, graphics hooks, encrypted DB reads, packet sniffing, Discord user tokens, and gameplay-advantage telemetry.

## Phase Checklist

### Milestone 1 — Core Pack Engine & Priority Arbitrator
- [x] **V3-00:** `00-pack-schema-registry-and-composer.md` — Zod schemas, `PackRegistry`, `ActivityComposer`
- [x] **V3-01:** `01-process-watcher-and-priority-arbitrator.md` — Read-only OS watcher, 7-level arbitrator, 90s grace TTL, 15s IPC coalescer

### Milestone 2 — The 61-Game Late-2026 Content Universe
- [x] **V3-02:** `02-universal-archetypes-and-core-9-packs.md` — 12 Universal Genre Archetypes + 9 Core Flagship Dossiers
- [x] **V3-03:** `03-expansion-packs-fps-and-coop.md` — 22 Expansion Packs (Competitive FPS + Extraction/Co-op/Party)
- [x] **V3-04:** `04-expansion-packs-sandbox-rpg-racing-and-index.md` — 30 Expansion Packs + Sub-15ms Alias Index + Hot-Reload + `validate:packs`

### Milestone 3 — Pure-TypeScript Real-Time Detectors (28 Live Games)
- [x] **V3-05:** `05-cluster-a-official-local-apis.md` — Cluster A: Official Local HTTP/HTTPS/UDP APIs (6 games)
- [x] **V3-06:** `06-cluster-b-log-tail-engine.md` — Cluster B: Shared Non-Locking Log Tailer (12 games)
- [x] **V3-07:** `07-cluster-c-window-titles-and-mod-bridges.md` — Cluster C: Window Titles & Authorized Mod Bridges (10 games)

### Milestone 4 — High-Craft Animated UI, Flows, & Companion Mini-Mode
- [x] **V3-08:** `08-ui-activity-stage-composer-and-grid.md` — Activity Stage Composer, Dual Library View, Dual Live Preview
- [x] **V3-09:** `09-ui-session-flow-timeline-and-command-palette.md` — Visual Session Flow Timeline (jitter & auto-step) + Command Palette v2
- [x] **V3-10:** `10-ui-live-detection-hud-and-mini-mode.md` — Live Detection Control Bar, Manual Lock Toast, Companion Mini-Mode (`360x210`)

### Milestone 5 — Optional Rust Vision Sidecar, Calibration Studio, & Release
- [x] **V3-11:** `11-cluster-d-rust-vision-sidecar-core.md` — Isolated Rust `presence-vision-sidecar.exe` (WGC/DXGI, dHash, WinRT/PP-OCRv6) *(crate authored cleanly; host cargo not installed — graceful fallback enabled)*
- [x] **V3-12:** `12-vision-supervisor-roi-packs-and-calibration-studio.md` — `VisionSupervisor`, Starter ROI Packs, Visual ROI Calibration Studio
- [ ] **V3-13:** `13-v3-safety-audit-setup-wizards-and-release.md` — Static Safety Audit, Setup Wizards, QA Matrix, Signed v3.0.0 Build

## AI Coding Agent Handoff Prompt
Use one fresh session per phase:
> *"Read `docs/v3/XX-<phase-file>.md` and implement every file listed in the Exact File Delta. Follow all TypeScript, Zod, and anti-cheat invariants. Run the Verification Gate commands with `pnpm` and report the exact pass/fail output."*
