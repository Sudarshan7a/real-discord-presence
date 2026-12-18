# Phase N6: Scale From 10 Games to All 63+ Flagships & Full Detectable Catalog

## 1. Objective & Scope
Graduate the proven 10-game dual-engine pipeline to cover **all 63+ flagship packs** and any searchable title in Discord's ~24,000-entry detectable catalog—while keeping the bundled app footprint under **250 KB** (one single `presence-stub-gui.exe` template) and runtime cached disk usage under **3 MB** (20-game LRU cap).

## 2. Target Files & LOC Budgets
- `src/games/catalog-sync-service.ts` (< 200 LOC) — Weekly cached sync of `GET /api/v10/applications/detectable` and `GET /api/v10/games/detectable/exclusions` stored under `<userData>/cache/discord-detectable-cache.json` with ETag/TTL support and offline bundled fallback
- `src/games/smart-exe-scorer.ts` (< 180 LOC) — Deterministic candidate ranker for all 63+ packs and arbitrary catalog titles
- `src/renderer/components/executable-variant-picker.tsx` (< 140 LOC) — Optional collapsible dropdown letting users switch executable variants (e.g., global vs. regional or DX11 vs. DX12) saved per `appId` in `LibraryStore`
- `scripts/verify-63-flagship-mapping.ts` (< 160 LOC) — Automated verification script checking all 63 flagship packs against live/cached catalog metadata and outputting `logs/native-63-coverage-report.json`
- `tests/native/smart-exe-scorer.test.ts` (< 200 LOC) — Exclusion regex tests, `-test.exe` rejection, shipping preference, and 63-pack coverage assertions

## 3. Smart Executable Scorer Rules (`src/games/smart-exe-scorer.ts`)
For any catalog entry:
1. Keep ONLY `os === 'win32' && !is_launcher && name.trim().length > 0`.
2. Sanitize leading `>` marker, normalize slashes, reject traversal (`..`, drive letters, UNC), require `.exe` suffix.
3. Reject any candidate matching Discord's `/games/detectable/exclusions` list (exact names or regex patterns).
4. Penalize/reject QA and utility binaries containing `-test.exe`, `crashhandler`, `crashreporter`, `unins`, `setup`, `updater`, `launcher`, `eac_launcher`, `beservice`.
5. Score remaining candidates (highest wins):
   - `+40` if `arguments` is empty/null (less fragile than CLI-arg-gated wrappers)
   - `+25` if filename contains `-shipping.exe` or `-win64-shipping.exe`
   - `+15` if path includes a distinctive parent subfolder (reduces false-positive collision)
   - `-1` per extra 10 characters beyond 40 chars (prefers concise clean paths)
6. Return `{ tier, selected, candidates, steamAppId, reason }`.

## 4. Packaging & Zero-Bloat Verification
- Confirm `electron-builder` bundles **only ONE** binary (`sidecar/presence-stub-gui.exe`, ~150–250 KB) under `extraResources`—never 63 separate pre-generated `.exe` files.
- Verify `StubLruCache` caps `%LOCALAPPDATA%\game-presence-emulator\stubs` at `20` cached stamped copies (`<= ~3–5 MB` total disk footprint).

## 5. Final Release Gate Commands
Run sequentially; every command must exit `0`:
```powershell
pnpm run audit:safety
pnpm run validate:packs
pnpm run build:stub-gui
pnpm typecheck
pnpm run typecheck:renderer
pnpm test
pnpm exec tsx scripts/verify-63-flagship-mapping.ts
pnpm build
```

## 6. HARD STOP — FINAL PRODUCTION VERIFICATION (Human Sign-Off)
After the full release gate exits `0`, **STOP** and ask the user to verify:
1. Inspect `logs/native-63-coverage-report.json` — confirm every one of the 63 flagship packs classifies cleanly into `engine_a_win32`, `engine_a_steam_acf`, `engine_a_anticheat_guarded`, or `engine_b_console_only` with zero crashes or malformed paths.
2. Pick **3 games outside the original starter 10** (for example: *Elden Ring*, *Path of Exile 2*, and *osu!*) directly in the Electron app and confirm native detection works on the first click in **Auto** mode (both with Console Bridge linked and with Console Bridge stopped).
3. Confirm final disk usage under `%LOCALAPPDATA%\game-presence-emulator\stubs` stays compact and Task Manager is 100% clean after closing the app.
