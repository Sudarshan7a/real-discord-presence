# PHASE 3 AI IDE PROMPT: Compounding Growth, Contributor Loops & Packaging Polish (`game-presence-emulator-discord`)

Phases 1 and 2 (pre-push governance, CI/release workflows, static landing site, WinGet/Scoop/itch.io automation, and Submission Kit) are complete. Now add the **compounding growth infrastructure**—low-barrier contributor onboarding, in-app issue reporting, Chocolatey packaging prep, and a factual technical postmortem outline—without bloating the app or breaking any invariants.

## 1. Non-Negotiable Rules (Hard Stop)

* **Package Manager:** Use **`pnpm` ONLY**. Never use `npm` or `npx`.

* **Zero Regression:** Do not alter existing runtime telemetry logic or weaken any Vitest assertions.

* **Safety & Privacy Invariant:** `pnpm run audit:safety` must remain 100% GREEN. Never collect telemetry, never auto-upload logs, and never include Discord tokens or local usernames in pre-filled GitHub Issue URLs.

* **Strict CSP & `< 300 LOC`:** Any UI additions must follow the matte-dark studio aesthetic, use zero `innerHTML` / `dangerouslySetInnerHTML`, and stay well under 300 LOC.

* **No Automated External PRs:** Generate local files and templates only; never auto-submit to Awesome lists, Chocolatey, or external directories.

## 2. Tasks to Execute Now

### Task 1: In-App Help, Release Notes & Pre-Filled Bug Report Links

Add a clean, non-intrusive **Help & Feedback** section (e.g., inside the existing Settings drawer or Studio footer) with external links opened safely via `shell.openExternal` (allowlisted `https://github.com/...` URLs only):

1. **Report a Bug:** Opens the repo's `.github/ISSUE_TEMPLATE/bug_report.yml` URL pre-filled with *only* non-sensitive metadata: `appVersion`, `osPlatform` (`win32`), and `activeGameId` (if any)—never paths, usernames, or tokens.

2. **Request a Game Dossier:** Opens `feature_request.yml` pre-filled for adding a new game pack/dossier.

3. **GitHub Discussions & Releases:** Direct links to Discussions (community help) and Releases (changelog).

### Task 2: Low-Barrier Contributor Onboarding (`docs/CONTRIBUTING_DOSSIERS.md`)

Make it effortless for community members to contribute new games (the highest-leverage way to earn organic stars and PRs):

1. Write a concise, step-by-step guide showing how to add a new game dossier/pack, verify its Discord Application ID, and run `pnpm run validate:packs`, `pnpm run compile:dossiers`, and `pnpm run test:replays`.

2. Add a clean `.github/ISSUE_TEMPLATE/new_game_dossier.yml` template asking for: Game Name, Official Discord App ID (if known), `.exe` name, and whether it uses kernel anti-cheat.

3. Add a `.github/FUNDING.yml` template (commented out until the maintainer adds their GitHub Sponsors / Ko-fi handle).

### Task 3: Chocolatey Packaging Template (`packaging/chocolatey/`)

Prepare the Chocolatey package files so the maintainer can publish to the Chocolatey Community Repository once v1.x stabilizes:

1. Create `packaging/chocolatey/game-presence-emulator.nuspec` with accurate metadata, license URL, project URL, and tags (`discord`, `rich-presence`, `gaming`, `windows`, `electron`, `rust`).

2. Create `packaging/chocolatey/tools/chocolateyinstall.ps1` using standard `Install-ChocolateyPackage` with SHA-256 checksum verification pointing to GitHub Releases.

3. Add `.github/workflows/chocolatey.yml` triggered on `release: [published]`, guarded cleanly behind `if: ${{ secrets.CHOCO_API_KEY != '' }}` so it skips gracefully until activated.

### Task 4: Technical Postmortem Outline (`docs/launch/TECHNICAL_POSTMORTEM_OUTLINE.md`)

Draft a **factual, engineering-first outline** (not a finished AI blog post) for the maintainer to rewrite in their own voice on dev.to / Hashnode / personal blog:

* **Angle:** *"Building a Zero-Intrusion Discord Game Presence Engine on Windows: WGC Pixel Anchors, Rust Sidecars, and Anti-Cheat Safety."*

* **Sections to Outline:**

  1. Why naive memory-reading / DLL-hooking tools break anti-cheat and how the 6-channel read-only pipeline (`C1`–`C6`) avoids it.

  2. Keeping `presence-vision-sidecar` at `0 MB` idle RAM and `< 1.5%` active CPU using `Windows.Graphics.Capture` + normalized ROI probes + `--replay-frame` deterministic CI tests.

  3. Solving Discord's ephemeral IPC limitation cleanly with the Dual-Engine Router (Engine A Win32 GUI Stub + Engine B hardened `127.0.0.1` loopback bridge).

  4. Lessons learned auditing 92 Discord Application IDs and enforcing `audit:safety` automatically in CI.

* Include exact file paths and short real code references from the repo so the maintainer can pull authentic snippets when writing.

## 3. Mandatory Final Verification Gate

Run the full verification chain locally and ensure 0 errors and 0 skipped tests:

```
pnpm typecheck
pnpm test
pnpm run release:verify:v4
pnpm run validate:packs
pnpm build

```

## 4. Required Output Summary

Finish with a concise checklist showing:

1. Every file created or modified.

2. Exact pass/fail status of all 5 verification commands.

3. Confirmation that `shell.openExternal` only permits allowlisted `https://github.com/` URLs and passes `audit:safety`.