# Optional History Sync Stub Engine — 7-Phase Master Specification (`S0`–`S6`)

> **Execution Model:** Implement strictly **one phase at a time** (`S0` -> `S6`). This subsystem is **opt-in and disabled by default** (`syncLastPlayedStub: false`), designed solely to update Discord Desktop Activity History (`"Last played X ago"` / Recently Played) during manual emulation on supported Win32 titles—never for Discord Quest spoofing or token access.

## Non-Negotiable Safety Rules
- **Zero Memory / Injection APIs:** `sidecar/presence-stub` is a minimal headless Rust binary (`#![windows_subsystem = "windows"]`) with zero memory, network, hook, or registry APIs.
- **No Shell Interpolation:** Always spawn with `shell: false`, `windowsHide: true`, and strict `<stubsRoot>` path containment.
- **No Real-Game or Anti-Cheat Collisions:** Never run a stub when the real game is running or when its guarded anti-cheat service is active (`vgc`, `vgtray.exe`, `BEService`, `EasyAntiCheat_EOS`, `FACEITService`, `SGuard64.exe`).
- **Automatic Crash Cleanup:** `presence-stub.exe` blocks at 0% CPU on its inherited `stdin` pipe and exits immediately if Electron closes, crashes, or is task-killed.

## Phase Execution Checklist

| Phase | Specification File | Core Deliverable | Status |
|---|---|---|---|
| **S0** | `docs/v4/stub/S0-catalog-executable-intelligence-and-classifier.md` | Zod schemas, `executable-resolver.ts`, catalog `executables[]` preservation & Tier classifier | [ ] |
| **S1** | `docs/v4/stub/S1-rust-presence-stub-binary.md` | Zero-CPU self-cleaning Rust stub binary (`sidecar/presence-stub`) & packaging | [ ] |
| **S2** | `docs/v4/stub/S2-stub-process-manager-and-safety-policy.md` | `StubSafetyPolicy`, `StubProcessManager` (NTFS hardlinks, `EXDEV` fallback, AV lock retries, orphan sweep) | [ ] |
| **S3** | `docs/v4/stub/S3-ipc-pid-merging-and-coordinator-handoff.md` | `HardenedDiscordIpc` `args.pid` merge, `PresenceManager` sequencing, `V3RuntimeCoordinator` real-game handoff | [ ] |
| **S4** | `docs/v4/stub/S4-ui-controls-eligibility-timer-and-warnings.md` | Typed IPC channels, opt-in toggle, compatibility pills, variant picker, 120s eligibility timer, multi-Discord warning | [ ] |
| **S5** | `docs/v4/stub/S5-safety-audit-extension-and-test-matrix.md` | `scripts/audit-safety.mjs` Rust/stub extensions & automated regression suite | [ ] |
| **S6** | `docs/v4/stub/S6-live-discord-desktop-verification-suite.md` | `scripts/live-stub-verification.mjs` 5-scenario live Discord Desktop verification & report | [ ] |

## Universal Gate Commands
```powershell
pnpm run audit:safety
pnpm run validate:packs
pnpm typecheck
pnpm test
```
