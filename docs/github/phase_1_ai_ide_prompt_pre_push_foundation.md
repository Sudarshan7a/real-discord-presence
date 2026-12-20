# PHASE 1 AI IDE PROMPT: Pre-Push GitHub Foundation (`game-presence-emulator-discord`)

You are preparing **`game-presence-emulator-discord`** (Windows Desktop Electron + TypeScript `strict: true` + `pnpm` + Rust Cargo sidecars) for its **first public GitHub push today**.

Execute every task below cleanly without breaking any existing functionality, tests, dossiers, packs, or safety invariants.

## 1. Non-Negotiable Rules (Hard Stop)

* **Package Manager:** Use **`pnpm` ONLY**. Never use `npm` or `npx`.

* **Zero Regression:** Do not modify application runtime logic or weaken any existing test assertions. All 61 packs, 63 V4 dossiers, 92 verified Discord App IDs, and all Vitest suites must remain 100% passing.

* **Safety Invariant:** `pnpm run audit:safety` must remain 100% GREEN.

* **No Fabricated Proof:** Do NOT invent fake benchmarks, fake download counts, or placeholder external image URLs. Use clean `<!-- HUMAN_TODO: ... -->` markers where real screenshots/demo GIFs belong.

* **No AI Marketing Slop:** Keep all prose direct, technical, and honest—ban buzzwords like *"revolutionize"*, *"seamless"*, *"elevate"*, *"game-changing"*, or *"next-level"*.

## 2. Tasks to Execute Now

### Task 1: Secret, Personal Path & `.gitignore` Hygiene Audit

1. Inspect `.gitignore` and ensure it excludes: `node_modules/`, `dist/`, `release/`, `out/`, `target/`, `.env`, `.env.*`, `*.log`, `*.local`, local user data/cache folders, and OS junk (`Thumbs.db`, `.DS_Store`).

2. Scan the entire tracked repository (`src/`, `electron/`, `sidecar/`, `docs/`, `scripts/`, `packs/`, `dossiers/`) for:

   * Hardcoded personal Windows paths (`C:\Users\...`)

   * Accidental API keys, Discord tokens, webhooks, or personal emails

   * Committed build artifacts or local database/JSON state files

3. Report any findings clearly in your final summary (and redact/remove safe accidental artifacts without touching real game metadata).

### Task 2: Repository Governance & Legal Files

Create clean, concise, repo-tailored files at the root and under `.github/`:

1. **`LICENSE`**: Add **GNU General Public License v3.0 (GPL-3.0)** (leave a clear note in your summary if the maintainer prefers MIT before committing).

2. **`SECURITY.md`**: Document supported versions, how to report vulnerabilities privately via GitHub Private Vulnerability Reporting, and a concise summary of the app's read-only / zero-memory-reading / anti-cheat-safe architecture.

3. **`CONTRIBUTING.md`**: Include local dev setup (`pnpm install`, `pnpm typecheck`, `pnpm test`, `pnpm run release:verify:v4`), module `< 300 LOC` guideline, and a clear policy requiring human review/disclosure for AI-assisted PRs.

4. **`CODE_OF_CONDUCT.md`**: Standard Contributor Covenant v2.1.

5. **`.github/ISSUE_TEMPLATE/bug_report.yml`** & **`feature_request.yml`**: Structured YAML forms asking for Windows version, app version, game title, and reproduction steps (reminding users never to paste Discord tokens).

6. **`.github/PULL_REQUEST_TEMPLATE.md`**: Checklist verifying `pnpm typecheck`, `pnpm test`, `pnpm run release:verify:v4`, and `audit:safety`.

### Task 3: GitHub Actions CI & Verifiable Release Workflows

Create two production-ready workflows under `.github/workflows/`:

1. **`.github/workflows/ci.yml`** (triggers on `push` to `main` and `pull_request`):

   * Runs on `windows-latest` with `pnpm` caching and Rust toolchain (`dtolnay/rust-toolchain@stable` + `Swatinem/rust-cache@v2`).

   * Runs the full verification chain:

     * `pnpm install --frozen-lockfile`

     * `pnpm typecheck`

     * `pnpm test`

     * `pnpm run release:verify:v4`

     * `pnpm run validate:packs`

     * `pnpm build`

     * `cargo clippy --all-targets -- -D warnings` and `cargo test` across `sidecar/*`

2. **`.github/workflows/release.yml`** (triggers on `v*.*.*` tags):

   * Runs the full verification gate first.

   * Builds the Windows release artifacts.

   * Generates `SHA256SUMS.txt` for all release binaries.

   * Attaches SLSA build provenance via `actions/attest-build-provenance@v2` (`permissions: id-token: write, attestations: write, contents: write`).

   * Publishes the GitHub Release with auto-generated notes and `SHA256SUMS.txt`.

   * Includes an optional VirusTotal upload step that runs cleanly *only* when `secrets.VT_API_KEY` is configured (skips gracefully if unset).

### Task 4: Windows Packaging Readiness Check

* Inspect the existing Electron build/packaging config (`package.json` / `electron-builder` config).

* Ensure `appx` / MSIX target metadata is cleanly structured (or add a ready-to-use `electron-builder` Windows config) and verify that any custom auto-updater logic is guarded behind `if (!process.windowsStore)` so Microsoft Store submissions won't be rejected later.

### Task 5: Conversion-Focused `README.md`

Create or update `README.md` with this exact high-signal structure:

1. **Header:** Project name, crisp one-sentence value proposition, and clean shields.io badges (CI status, License, Latest Release, Windows).

2. **Hero Media Slot:** `<!-- HUMAN_TODO: Add 10-15s silent demo GIF/MP4 (< 10 MB) showing live game detection + Discord Rich Presence updating -->`

3. **Why It Exists & Safety Guarantee:** Concise explanation of the 6 read-only channels (`C1`–`C6`), WGC vision sidecar, Dual-Engine native detection, and **Zero Game Intrusion** (no memory reading, no DLL injection, anti-cheat safe).

4. **Key Features:** Bullet list grounded strictly in what actually works today (63 V4 dossiers, 61 curated packs, 92 verified Discord App IDs, Calibration Studio v2, Live Signal Inspector, Engine A/B switching).

5. **Quick Start & Build from Source:** Exact `pnpm` commands for developers + link to GitHub Releases for end users.

6. **Non-Affiliation Disclaimer:** Explicit notice that this project is not affiliated with, endorsed by, or sponsored by Discord Inc., Riot Games, Valve, HoYoverse, or any listed game publisher; all trademarks belong to their respective owners.

## 3. Mandatory Final Verification Gate

After completing Tasks 1–5, run the entire verification chain locally and fix any issues introduced by your new files:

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

2. Results of the Secret/Path Hygiene Audit (clean or items flagged for manual review).

3. Exact pass/fail status of all 5 verification commands.

4. Any `<!-- HUMAN_TODO -->` items left for the maintainer before `git push`.