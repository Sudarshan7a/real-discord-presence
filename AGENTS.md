# Repository Rules & Guardrails (`game-presence-emulator` v4)

Windows desktop Discord Rich Presence launcher built with Electron, React 19, strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`), `electron-vite` (Vite 8 / Rolldown), Zod, Vitest, and Rust sidecars (`sidecar/*`).

## 1. Toolchain (`pnpm` Only)

- Always use **`pnpm`** (`pnpm install`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm dlx`). Never use `npm` or `npx`.
- Keep individual source files cohesive and concise (**< 300 LOC target**).

## 2. Non-Negotiable Safety Invariants

1. **Zero Game Intrusion:** No `ReadProcessMemory`, `WriteProcessMemory`, `OpenProcess` on game/system processes, DLL injection, DirectX/Vulkan hooks, or kernel anti-cheat tampering.
2. **Read-Only External I/O:** Logs, saves, replays, and lockfiles open read-only without locking.
3. **Hardened Process & Network Boundaries:** Always spawn child processes with `shell: false`. Bind local servers strictly to `127.0.0.1` (never `0.0.0.0`) with `Origin`, `Host`, and per-session token checks.
4. **Anti-Cheat & Account Safety:** Never spawn stubs while kernel anti-cheat is active. Never read Discord `Local Storage/leveldb`, self-bot, or spoof Discord Quests/Game Time badges.
5. **UI & CSP Discipline:** Matte-dark desktop studio, `tabular-nums` live readouts, strict CSP (zero `innerHTML` / `dangerouslySetInnerHTML`).

## 3. Folder Layout (V4)

- `src/shared/` — Shared schemas, errors, and Single Source of Truth IPC contract (`src/shared/ipc-contract.ts`).
- `src/core/` — Presence orchestration (`presence-manager.ts`), `PriorityArbitrator`, `V3RuntimeCoordinator`, Dual-Engine bridge/stub controllers, logger.
- `src/discord/` — Local Discord IPC named-pipe transport (`ipc-client.ts`) and payload sanitization.
- `src/detectors/` — Passive Cluster A/B/C/D detectors and `VisionSupervisor`.
- `src/v4/` — `TelemetryBus`, `FusionOrchestrator`, `PrestigeGate`, `PrestigeCopyCompiler`, `VisionSupervisorV2`, C1–C6 engines, and audio/spatial voice modules.
- `src/games/` & `src/storage/` — Discord catalog, library store, bundled icons, migrations.
- `src/renderer/` — React 19 + Tailwind v4 desktop studio renderer (`electron.vite.config.ts`).
- `electron/main/` & `electron/preload.ts` — Electron main process, tray/sleep lifecycle, typed `contextBridge`.
- `sidecar/` — Rust native sidecars (`presence-stub`, `presence-vision-sidecar`, `presence-audio-sidecar`); release binaries copied to `sidecar/bin/`.
- `packs/`, `dossiers/`, `scripts/`, `tests/` — Curated packs, compiled V4 dossiers, QA scripts, and Vitest suites.

## 4. Typed IPC Contract Rule

Every new IPC channel must be declared in `src/shared/ipc-contract.ts` (`IpcInvokeMap` / `IpcEventMap`) first, registered via `handleIpc(...)` in `electron/main/`, and exposed via `electron/preload.ts` + `src/renderer/types/presence-api.d.ts`.

## 5. Verification Gate

Run after every change:
```powershell
pnpm run audit:safety
pnpm run validate:packs
pnpm typecheck
pnpm test
pnpm run release:verify:v4
pnpm build
```
When any Rust crate under `sidecar/` changes, also run:
```powershell
cargo clippy --all-targets -- -D warnings
cargo test
```
Use `pnpm dlx knip` (configured via `knip.json`) and `pnpm dlx oxlint src electron` to catch dead code and lint drift. Never weaken existing test assertions to justify a refactor.
