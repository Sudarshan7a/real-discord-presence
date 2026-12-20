# Game Presence Launcher

A Windows desktop studio for real-time Discord Rich Presence and read-only game telemetry across 60+ games—built with Electron, strict TypeScript, and zero-idle-RAM Rust sidecars.

[![CI](https://github.com/Sudarshan7a/real-discord-presence/actions/workflows/ci.yml/badge.svg)](https://github.com/Sudarshan7a/real-discord-presence/actions/workflows/ci.yml)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)
[![Latest Release](https://img.shields.io/github/v/release/Sudarshan7a/real-discord-presence?include_prereleases)](https://github.com/Sudarshan7a/real-discord-presence/releases/latest)
[![Platform: Windows 10/11](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0078D6.svg)](#where-to-download)

![Game Presence Launcher demo walkthrough](docs/media/demo-preview.gif)

*Prefer video? Watch the [MP4 walkthrough](docs/media/demo-walkthrough.mp4) or try the [interactive website demo](https://sudarshan7a.github.io/real-discord-presence/).*

---

## Where to Download

| Download | Link |
| --- | --- |
| **Windows Installer (`.exe`)** | [GamePresenceStudio-Windows-Setup.exe](https://github.com/Sudarshan7a/real-discord-presence/releases/latest/download/GamePresenceStudio-Windows-Setup.exe) |
| **Windows Portable (`.exe`)** | [GamePresenceStudio-Windows-Portable.exe](https://github.com/Sudarshan7a/real-discord-presence/releases/latest/download/GamePresenceStudio-Windows-Portable.exe) |
| **All Releases, Checksums & Attestations** | [Latest release](https://github.com/Sudarshan7a/real-discord-presence/releases/latest) |
| **Project Website & Interactive Demo** | [sudarshan7a.github.io/real-discord-presence](https://sudarshan7a.github.io/real-discord-presence/) |

The installer and portable filenames are stable, so the links above always resolve to the newest release.

## How to Use

1. **First launch.** Run the installer (or the portable `.exe`). No account, API key, or sign-in is needed. The app starts in matte-dark Presence Studio and connects to Discord over local IPC (`discord-ipc-0`).
2. **Auto-Detection vs. Manual Studio Mode.** Enable detection to let the running game update your presence automatically, or pick a game in Presence Studio, choose an activity template, and press **Apply Presence**. Default game icons are drawn natively by Discord through the game's official `application_id`.
3. **Optional Engine B console bridge.** For "Last Played" activity history, open the Studio Bridge panel and paste the read-only console snippet into Discord's DevTools console. It resolves artwork through Discord's own `ApplicationAssetUtils.fetchAssetIds` and never reads tokens or local storage.
4. **Troubleshooting SmartScreen & verification.**
   - Unsigned builds may show a Windows SmartScreen prompt: choose **More info → Run anyway** only after checking the file hash below.
   - Download `SHA256SUMS.txt` from the release and verify:
     ```powershell
     Get-FileHash .\GamePresenceStudio-Windows-Setup.exe -Algorithm SHA256
     ```
     Compare the output with the matching line in `SHA256SUMS.txt`. You can also upload the `.exe` to [VirusTotal](https://www.virustotal.com/) and check the release's SLSA build provenance attestations on GitHub.
   - If images are blank in the live activity, check the Studio logs for `SET_ACTIVITY ACK` and `SET_ACTIVITY reply assets.large_image`. Unverified asset keys are omitted on purpose so Discord falls back to the official game icon.

## Why It's Anti-Cheat Safe

- **Zero game intrusion:** no `ReadProcessMemory`, `WriteProcessMemory`, `OpenProcess` on game/system processes, DLL injection, or DirectX/Vulkan hooks.
- **Read-only external I/O:** logs, saves, replays, and lockfiles open read-only without locking.
- **Hardened boundaries:** child processes spawn with `shell: false`; local servers bind to `127.0.0.1` only with `Origin`, `Host`, and per-session token checks.
- **Account safety:** never reads Discord `Local Storage/leveldb`, never self-bots, never spoofs Quests or Game Time badges, and suppresses stub launch while kernel anti-cheat (such as Vanguard `vgc`) is running.
- **Verified in CI:** `pnpm run audit:safety` fails the build if a banned pattern appears in `src/`, `electron/`, or `sidecar/`.

## Screenshots

| Presence Studio | Game Library |
| --- | --- |
| ![Presence Studio showing VALORANT activity and Discord preview](docs/media/hero-studio.png) | ![Searchable game library grid](docs/media/game-library.png) |

| Live Signal Inspector | Social Preview |
| --- | --- |
| ![Live Signal Inspector with prestige gate controls](docs/media/signal-inspector.png) | ![Game Presence Launcher social banner](docs/media/social-preview.png) |

## Architecture Overview

- **Electron main process (`electron/main/`)** — window/tray lifecycle, typed IPC contract, loopback bridge server, and Rust sidecar supervision.
- **Core engine (`src/core/`, `src/discord/`)** — `PresenceManager`, `PriorityArbitrator`, Discord IPC client, payload sanitizer, Engine A stub coordinator, and Engine B console bridge with live asset normalization.
- **V4 telemetry (`src/v4/`, `src/detectors/`)** — `TelemetryBus`, `FusionOrchestrator`, prestige gates, compiled dossiers, and read-only channels `C1`–`C6`:
  - `C1` loopback HTTP/WS APIs on `127.0.0.1`
  - `C2` read-only log/replay parsers
  - `C3` window title and process watchers
  - `C4` Windows Graphics Capture (WGC) pixel anchors in a Rust vision sidecar
  - `C5` opt-in local mod bridges
  - `C6` public read-only ladder clients
- **Rust sidecars (`sidecar/`)** — `presence-stub` (Win32 Engine A stub), `presence-vision-sidecar` (WGC vision), `presence-audio-sidecar` (WASAPI/SMTC audio). Each exits when idle to `0 MB` RAM.
- **Packs & dossiers (`packs/`, `dossiers/`, `src/generated/v4-dossiers.json`)** — 61 curated flagship packs, 12 universal archetypes, and 63 compiled V4 dossiers validated by `pnpm run validate:packs`.
- **Renderer (`src/renderer/`)** — React 19 + Tailwind v4 studio UI with live Discord preview, command palette, calibration studio, audio focus panel, and Live Signal Inspector.
- **Website (`website/`)** — static Astro + Tailwind v4 landing page with React islands, deployed to GitHub Pages.

## Development Setup

Requirements: Windows 10/11 (x64), Node.js 22+, **`pnpm`** (do not use `npm` or `npx`), and Rust stable (`cargo`) for sidecars.

```powershell
# Install dependencies
pnpm install

# Run the desktop app in development
pnpm dev

# Typecheck and unit tests
pnpm typecheck
pnpm test

# Full V4 verification gate
pnpm run release:verify:v4

# Build the Electron app
pnpm build

# Build Rust sidecars (release) and copy them to sidecar/bin
pnpm run build:sidecars

# Build Windows installer + portable .exe into release/
pnpm run dist:win

# Re-capture demo screenshots, MP4, GIF, and social preview
pnpm run capture:media

# Build the static landing page
pnpm --dir website install
pnpm --dir website build
```

When modifying any Rust crate under `sidecar/`:

```powershell
cargo clippy --all-targets -- -D warnings
cargo test
```

## Contributing & Security

- Read [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/CONTRIBUTING_DOSSIERS.md](docs/CONTRIBUTING_DOSSIERS.md) before opening a pull request.
- Report vulnerabilities privately through [SECURITY.md](SECURITY.md).
- Community expectations are in [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- Licensed under the [GNU General Public License v3.0](LICENSE).

## Disclaimer

This is an independent open-source project and is not affiliated with, endorsed by, or sponsored by Discord Inc., Riot Games, HoYoverse, Valve Corporation, or any listed game publisher. All trademarks belong to their respective owners.
