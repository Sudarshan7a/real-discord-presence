# PHASE 2 AI IDE PROMPT: Landing Site, Windows Package Channels & Submission Kit (`game-presence-emulator-discord`)

Phase 1 (governance, CI/CD, and `README.md`) is complete. Now prepare the **free distribution channels**, **static landing/docs site**, and **plain-text Submission Kit** so the maintainer can publish across Windows package managers and directories immediately after the first public release.

## 1. Non-Negotiable Rules (Hard Stop)

* **Package Manager:** Use **`pnpm` ONLY**. Never use `npm` or `npx`.

* **Zero Regression:** Do not touch core Electron/Rust runtime logic or alter any existing Vitest assertions.

* **Safety Invariant:** `pnpm run audit:safety` must remain 100% GREEN.

* **Zero Tracking Bloat / Strict CSP:** The landing site must be 100% static HTML/CSS/minimal JS with zero invasive trackers (optional privacy-friendly Umami/GoatCounter placeholder comment only).

* **No AI PRs for External Repos:** Do NOT auto-submit PRs to `is-a.dev`, `microsoft/winget-pkgs`, or Awesome lists—generate the local files and clean templates only so the maintainer submits them manually.

## 2. Tasks to Execute Now

### Task 1: Static Landing & Docs Site (`site/` or `docs-site/`)

Scaffold a lightweight, ultra-fast static landing page ready for **GitHub Pages** or **Cloudflare Pages** (zero cost):

1. **Design & Aesthetic:** Matte-dark desktop studio theme matching the Electron app (`#0b0d12` / `#12151e` surfaces, crisp hairline borders, `tabular-nums` stat chips, responsive mobile/desktop layout, zero generic SaaS gradients or stock illustrations).

2. **Core Sections:**

   * **Hero:** Crisp one-line value prop, direct **Download for Windows** CTA (pointing to GitHub Releases `latest`), and a clean media container with `<!-- HUMAN_TODO: Embed demo.mp4 / demo.gif -->`.

   * **Zero-Intrusion Trust Strip:** Clear visual breakdown of the 5 safety guarantees (No `ReadProcessMemory`, No DLL Injection, Read-Only I/O, `127.0.0.1` Loopback Only, Anti-Cheat Safe).

   * **Feature Grid:** 6-Channel V4 Telemetry (`C1`–`C6`), WGC Vision Sidecar (`0 MB` idle RAM), Dual-Engine Native Detection (Engine A/B), and 63 Dossiers / 92 Verified Discord App IDs.

   * **Install Options:** Tabs for GitHub Release (`.exe`/`.msix`), WinGet (`winget install ...`), and Scoop (`scoop bucket add ...`).

3. **SEO & Discoverability:**

   * Include `<meta>` OpenGraph + Twitter Card tags referencing the `1280x640` Social Preview image.

   * Embed valid **`SoftwareApplication` JSON-LD** structured data (`operatingSystem: "Windows 10, Windows 11"`, `applicationCategory: "UtilitiesApplication"`, `offers.price: "0"`).

4. **Auto-Deploy Workflow:** Add `.github/workflows/pages.yml` to build and deploy `site/` automatically to GitHub Pages on push to `main` (only when `site/**` changes).

### Task 2: Windows Package Manager Automation (WinGet & Scoop)

1. **WinGet Auto-Releaser (`.github/workflows/winget.yml`):**

   * Wire `vedantmgoyal9/winget-releaser@main` triggered on GitHub Release `published`.

   * Guard execution cleanly so it runs only when `secrets.WINGET_TOKEN` is set (skips gracefully until the maintainer creates the PAT).

   * Add a `packaging/winget/README.md` with the exact one-time initial `wingetcreate new` command for the maintainer.

2. **Scoop Manifest Template (`packaging/scoop/game-presence-emulator.json`):**

   * Generate a valid Scoop manifest with `version`, `description`, `homepage`, `license`, `architecture.64bit.url`, `hash`, `shortcuts`, `checkver` (`github`), and `autoupdate` configured for GitHub Releases.

   * Include a 5-line `packaging/scoop/README.md` explaining how to push this file into a personal `scoop-bucket` repo.

### Task 3: itch.io Automated Push Workflow

* Add `.github/workflows/itch.yml` (triggered on release `published` or `workflow_dispatch`) using `butler push` for the Windows portable/installer build.

* Guard cleanly behind `if: ${{ secrets.BUTLER_API_KEY != '' }}` so it never fails before the maintainer links their itch.io account.

### Task 4: Maintainer Submission Kit (`docs/launch/SUBMISSION_KIT.md`)

Generate a clean, copy-pasteable plain-text reference sheet (zero hype/buzzwords) containing:

* **1-Sentence Tagline** (< 80 chars) for GitHub, AlternativeTo, and itch.io.

* **Short Description** (\~250 chars) for directories (FossHub, MajorGeeks, Microsoft Store).

* **Technical Feature Bullets** (5–7 factual bullets covering V4 telemetry, WGC sidecar, Engine A/B, and safety invariants).

* **System Requirements & Metadata:** Windows 10/11 x64, License, Repo URL, Releases URL, Privacy/Zero-Telemetry statement.

* **Honest Show HN / Reddit Technical Outline:** Bullet points of real engineering trade-offs (WGC vs. hooks, Engine A vs. Engine B, anti-cheat boundaries) for the maintainer to rewrite in their own voice.

## 3. Mandatory Final Verification Gate

Run the entire verification chain locally (plus verify the static site builds cleanly with 0 errors):

```
pnpm typecheck
pnpm test
pnpm run release:verify:v4
pnpm run validate:packs
pnpm build

```

## 4. Required Output Summary

Finish with a concise checklist showing:

1. All files created under `site/`, `packaging/`, `.github/workflows/`, and `docs/launch/`.

2. Exact pass/fail status of all 5 verification commands + static site build.

3. Exact GitHub Secrets the maintainer needs to add later (`WINGET_TOKEN`, `BUTLER_API_KEY`, `VT_API_KEY`) to activate each automated channel.