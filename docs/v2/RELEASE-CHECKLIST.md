# Game Presence Launcher V2.0 — Release QA Checklist

## Automated Gates (Run Before Packaging)

- [x] `pnpm typecheck` passes with `0` errors across `tsconfig.json` and `tsconfig.renderer.json`
- [x] `pnpm test` passes all automated unit, protocol, migration, and regression smoke tests
- [x] `pnpm build` compiles main/preload and bundles modular renderer via `esbuild` with zero warnings
- [x] Static safety audit verifies zero `innerHTML`, zero `nodeIntegration: true`, zero `contextIsolation: false`, zero Discord token/LevelDB access, and zero process/memory injection APIs
- [x] `pnpm dist:win` produces NSIS installer (`release/Game Presence Launcher Setup 2.0.0.exe`) and portable executable (`release/Game Presence Launcher 2.0.0.exe`)

## Manual Windows Failure-Injection QA Matrix (Run on Packaged Build)

| # | Scenario | Result | Notes |
| :--- | :--- | :--- | :--- |
| QA-01 | Fresh First-Run Install (no `%APPDATA%\game-presence-emulator`) | [ ] | |
| QA-02 | V1 -> V2 Upgrade Preservation (`library.v1.bak.json` created) | [ ] | |
| QA-03 | Offline Launch (cached/fallback catalog + Custom App ID) | [ ] | |
| QA-04 | Admin Permission Mismatch (`EACCES` halts & shows red banner) | [ ] | |
| QA-05 | Discord Kill & Restart (amber tray -> auto-reconnects) | [ ] | |
| QA-06 | Windows Sleep / Wake (`powerMonitor` resume reconnects cleanly) | [ ] | |
| QA-07 | Rapid Preset Spam (coalesced 15.5s update, elapsed timer preserved) | [ ] | |
| QA-08 | Single-Instance Lock & Tray (`X` hides to tray, Quit clears presence) | [ ] | |
| QA-09 | Corrupt JSON Recovery (`.corrupt-<ts>.json` preserved, `.bak` restored) | [ ] | |
| QA-10 | Quiet Hours & Quick-AFK (pauses, tray turns paused, resumes cleanly) | [ ] | |
