# Launch & Distribution Submission Kit

Copy-paste, plain-text reference sheet for GitHub settings, Windows software directories, Microsoft Store, itch.io, and launch wave drafts. Zero buzzwords—edit drafts into your own voice before posting.

> **Repo Slug Check:** Your local `origin` remote is currently `https://github.com/Sudarshan7a/real-discord-presence.git`. If you publish under `https://github.com/Sudarshan7a/game-presence-emulator-discord.git` instead, update the URLs below (and in `README.md`, `site/index.html`, `packaging/*`, and `electron/main/ipc-links-handlers.ts`).

---

## 1. GitHub Repo Settings

- **About Description (138 chars):**
  ```text
  Anti-cheat-safe Windows Discord Rich Presence & game telemetry studio using read-only Rust WGC sidecars and dual-engine native detection.
  ```
- **Topics (12 tags):**
  ```text
  discord discord-rpc rich-presence electron typescript rust windows gaming valorant genshin-impact desktop-app telemetry
  ```
- **Click-paths after pushing:**
  1. **Social preview:** Settings -> General -> Social preview -> upload `assets/social-preview.png` (`1280x640`, `< 1 MB`).
  2. **Discussions:** Settings -> General -> Features -> check **Discussions**.
  3. **Private Vulnerability Reporting:** Security tab -> Advisories / Policy -> enable **Private vulnerability reporting**.
  4. **VirusTotal Secret:** Settings -> Secrets and variables -> Actions -> New repository secret -> name it `VT_API_KEY` (matches `.github/workflows/release.yml`).
  5. **Optional Distribution Secrets:** `WINGET_TOKEN` (`.github/workflows/winget.yml`), `BUTLER_API_KEY` (`.github/workflows/itch.yml`), `CHOCO_API_KEY` (`.github/workflows/chocolatey.yml`).

### Demo Clip Shrinker (GitHub's 10 MB Limit)

Record 10-15s with Windows Game Bar (`Win + Alt + R`) or OBS, then shrink to H.264:

```powershell
ffmpeg -i raw-demo.mp4 -c:v libx264 -pix_fmt yuv420p -crf 24 -vf "scale=1280:-2" -an -movflags +faststart demo-github.mp4
```

Upload `demo-github.mp4` by dragging it into GitHub's `README.md` web editor (or a blank Issue comment box without submitting) and paste the generated `https://github.com/user-attachments/assets/...` URL on its own line in `README.md`.

---

## 2. Core Copy & Metadata

- **1-Sentence Tagline (< 80 chars):**
  ```text
  Zero-intrusion Discord Rich Presence for Windows using read-only telemetry.
  ```
- **Short Description (~250 chars):**
  ```text
  Game Presence Emulator for Discord is an open-source Windows desktop app for real-time Rich Presence and game telemetry across 60+ games. Uses six read-only channels, a WGC pixel-anchor Rust sidecar, and zero memory reading or DLL injection.
  ```
- **System Requirements & Links:**
  - OS: Windows 10 or Windows 11 (x64)
  - License: GNU General Public License v3.0 (GPL-3.0)
  - Privacy / Telemetry: Zero cloud telemetry; 100% local state; redacted diagnostic export
  - Repository: `https://github.com/Sudarshan7a/real-discord-presence`
  - Releases: `https://github.com/Sudarshan7a/real-discord-presence/releases/latest`
  - Landing Site: `https://sudarshan7a.github.io/real-discord-presence/`

---

## 3. FossHub Listing (Copy-Paste)

- **Name:** Game Presence Emulator for Discord
- **License:** GPL-3.0 (Free & Open Source)
- **Category:** Gaming Utilities / Desktop Utilities
- **Short Summary:** Read-only Windows Discord Rich Presence and game telemetry studio with zero memory reading and Rust WGC sidecars.
- **Description:**
  ```text
  Game Presence Emulator for Discord is a Windows 10/11 desktop studio that updates Discord Rich Presence with live match and activity context across 60+ games without touching game memory or injecting DLLs.

  Key technical features:
  - Six read-only telemetry channels (C1-C6): loopback HTTP/WS endpoints, non-locking log/replay parsers, window title observers, Windows Graphics Capture (WGC) pixel anchors, opt-in mod bridges, and public read-only ladder clients.
  - Rust presence-vision-sidecar using WGC and normalized ROI probes; exits to 0 MB idle RAM and passes deterministic --replay-frame CI tests.
  - Dual-Engine Native Detection (Engine A zero-dependency Win32 stub suppressed while kernel anti-cheat is active; Engine B hardened 127.0.0.1 loopback bridge).
  - 63 compiled V4 game dossiers and 61 curated flagship packs validated on every build.
  - Automated CI safety audit blocking ReadProcessMemory, WriteProcessMemory, DLL hooks, shell: true, and 0.0.0.0 listeners.
  - Zero cloud telemetry. Every release ships with SHA256SUMS.txt and GitHub build provenance attestations.
  ```

---

## 4. AlternativeTo Listing (Copy-Paste)

- **Name:** Game Presence Emulator for Discord
- **Platform:** Windows
- **License:** Open Source (GPL-3.0)
- **Tags:** `discord`, `rich-presence`, `discord-rpc`, `gaming`, `telemetry`, `open-source`
- **Description:**
  ```text
  Open-source Windows desktop studio for real-time Discord Rich Presence and game telemetry across 60+ games. Designed to avoid anti-cheat risk: zero ReadProcessMemory, zero DLL injection, non-locking read-only file I/O, loopback-only bridges (127.0.0.1), and an isolated Rust Windows Graphics Capture sidecar that drops to 0 MB RAM when idle.
  ```
- **Alternatives it sits alongside:** CustomRP, PreMiD, EasyRP (manual/browser-based tools — emphasize read-only multi-channel game telemetry + anti-cheat safety).

---

## 5. Microsoft Store Listing (Copy-Paste)

> **Account note:** Choose **Individual** at `storedeveloper.microsoft.com` (free worldwide) unless you already have a registered company and D-U-N-S number—Microsoft does not convert Individual accounts to Company accounts later. Keep auto-updaters disabled whenever `process.windowsStore` is `true`.

- **App Title:** Game Presence Launcher
- **Category:** Utilities & tools -> System / Gaming
- **Pricing:** Free
- **Short Description:**
  ```text
  Read-only Windows Discord Rich Presence and live game telemetry studio across 60+ games with zero memory reading or DLL injection.
  ```
- **Full Description:**
  ```text
  Game Presence Launcher is a lightweight, open-source Windows desktop studio for live Discord Rich Presence across 60+ games.

  Instead of static manual statuses or intrusive memory-reading hooks, it observes games through six strictly read-only channels (C1-C6): local 127.0.0.1 endpoints, non-locking log and replay readers, window title metadata, Windows Graphics Capture (WGC) pixel anchors in an isolated Rust sidecar, opt-in mod bridges, and public read-only ladder APIs.

  Safety and privacy by design:
  - No ReadProcessMemory, WriteProcessMemory, DLL injection, or DirectX/Vulkan hooks.
  - Non-locking read-only file access for logs, saves, and lockfiles.
  - Vision sidecar exits to 0 MB idle RAM when inactive.
  - Stub detection is blocked whenever kernel anti-cheat is active.
  - Zero cloud telemetry, zero Discord token access, and redacted local diagnostic exports.

  Independent open-source software (GPL-3.0). Not affiliated with Discord Inc., Riot Games, HoYoverse, Valve, or any listed game publisher.
  ```
- **Privacy Policy Summary:**
  ```text
  Game Presence Launcher does not collect, transmit, or sell user data or analytics. All settings, packs, and logs remain locally on the user's Windows device. Users can inspect or export a redacted diagnostic bundle manually; OS usernames, raw IPv4 addresses, and credentials are stripped before export.
  ```

---

## 6. itch.io Page Copy (Copy-Paste)

- **Title:** Game Presence Emulator for Discord
- **Classification:** Tool
- **Kind of project:** Downloadable (Windows)
- **Pricing:** Free / $0 (optional tip)
- **Short tagline:** Read-only Windows Discord Rich Presence studio (60+ games, Rust WGC sidecars).
- **Description:**
  ```text
  A matte-dark Windows 10/11 desktop studio for live Discord Rich Presence across 60+ games (VALORANT, CS2, Genshin Impact, and more) without risky memory reading or DLL injection.

  What's included:
  - 6 read-only telemetry channels (C1-C6)
  - Rust Windows Graphics Capture (WGC) sidecar with 0 MB idle RAM
  - Dual-Engine Native Detection with anti-cheat stub suppression
  - 63 compiled V4 game dossiers & Calibration Studio v2
  - Redacted local debug bundle export & zero cloud telemetry

  Source code & checksums: GitHub Releases (GPL-3.0).
  Not affiliated with Discord Inc., Riot Games, Valve, HoYoverse, or any listed publisher.
  ```

---

## 7. Show HN Maker Comment (Outline — Rewrite in Your Voice)

- **Title idea:** `Show HN: Zero-intrusion Discord Rich Presence for Windows using read-only Rust WGC sidecars`
- **Opening (2 sentences):** Why I built it — existing Rich Presence tools are either static manual text or hook/read game memory, which conflicts with modern kernel anti-cheat.
- **Architecture breakdown (4 crisp bullets):**
  - Six read-only channels (`C1`-`C6`) feeding `PriorityArbitrator` (`src/core/priority-arbitrator.ts`).
  - `presence-vision-sidecar` using `Windows.Graphics.Capture` + tiny normalized ROI pixel anchors instead of OCR/hooks; `0 MB` idle RAM and `--replay-frame` deterministic CI tests.
  - Dual-Engine Router: Engine A zero-dependency Win32 stub (suppressed whenever kernel anti-cheat runs) vs. Engine B hardened `127.0.0.1` loopback bridge (`Origin`, `Host`, per-session token).
  - `scripts/audit-safety.mjs` runs in CI and fails the build on `ReadProcessMemory`, `WriteProcessMemory`, `SetWindowsHookEx`, `shell: true`, `0.0.0.0` listeners, or unsafe renderer HTML.
- **Honest limitations:** Windows 10/11 x64 only; unsigned installer on v1 until code signing / Store MSIX lands (`SHA256SUMS.txt` + SLSA build provenance included on every release).
- **Close with a real question:** Ask how others handle non-intrusive desktop game state observation or code-signing trade-offs for solo OSS Windows apps.

---

## 8. dev.to / Hashnode Postmortem Pointer

Full factual engineering outline with exact repo file paths lives at:
`docs/launch/TECHNICAL_POSTMORTEM_OUTLINE.md`

---

## 9. Creator Outreach Email Drafts (Tweak Before Sending)

**Subject options:**
- `Open-source Windows Discord Rich Presence tool (anti-cheat-safe, no memory reading)`
- `Built a read-only Discord RPC studio for VALORANT / CS2 / 60+ games`

**Body template (short, direct, no hype):**
```text
Hi [Name],

I built an open-source Windows desktop app called Game Presence Emulator for Discord. It shows live match and activity status across 60+ games (like [Game they cover]) using read-only telemetry and Windows Graphics Capture—no memory reading, no DLL injection, and automatic stub suppression when kernel anti-cheat is running.

Repo + release checksums: https://github.com/Sudarshan7a/real-discord-presence
Short overview: https://sudarshan7a.github.io/real-discord-presence/

Sharing in case it's useful for your setup or a Discord tools roundup—no obligation at all. Happy to answer any technical questions about the safety architecture or add a game dossier if one you play is missing.

Best,
Sudarshan
```
