# Phase V3-12: Vision Supervisor, Starter ROI Packs & Visual ROI Calibration Studio

## 1. Scope & Non-Goals
- **In Scope:**
  - Implement `VisionSupervisor` (`src/detectors/cluster-d/vision-supervisor.ts`): spawns `presence-vision-sidecar.exe` **only** when an opted-in Cluster D game holds foreground focus (0 MB RAM when idle or playing Clusters A/B/C/E), forwards focus pause/resume commands, auto-restarts on unexpected exit with exponential backoff, and routes detections into the 7-Level Priority Arbitrator (2-tick confirmation).
  - Author starter normalized ROI packs for the **8 Core Cluster D games** (*Genshin Impact*, *Wuthering Waves*, *Where Winds Meet*, *Zenless Zone Zero*, *Fortnite Enhanced*, *Marathon*, *STALZONE*, *VALORANT Enhanced*) plus high-value expansion templates (*Overwatch*, *HELLDIVERS 2*, *Deadlock*, *Honkai: Star Rail*).
  - Build the in-app **Visual ROI Calibration Studio**: load a screenshot or grab one paused game frame via `grab_frame`, visually draw/drag normalized `[0..1]` ROI boxes, toggle `screen-edge` vs. `virtual-16x9`, run a live `dHash`/OCR match test, and save patched ROI overrides straight to `%APPDATA%/<app>/packs/` when a game updates its HUD.
- **Non-Goals:** Do not package the final NSIS installer or run the full release QA matrix yet (Phase V3-13).

## 2. Exact File Delta
- **CREATE** `src/detectors/cluster-d/vision-supervisor.ts` (<270 LOC) — Child-process lifecycle, NDJSON parser, focus gating, crash backoff, and `grabFrame()` bridge.
- **CREATE** `packs/roi/core-cluster-d-rois.json` — Normalized starter `VisualRoiRule` sets for the 8 Core + 4 top Expansion Cluster D games.
- **CREATE** `src/renderer/components/roi-calibration-studio.ts` (<290 LOC) — Interactive canvas overlay for dragging ROI boxes, testing OCR output, and exporting `%APPDATA%` overrides.
- **CREATE** `tests/v3/vision-supervisor.test.ts` (<220 LOC) — Mock NDJSON child-process tests verifying focus pause/resume, crash auto-restart backoff, 2-tick arbitration, and normalized ROI export math.

## 3. Edge Cases & UX Guidance
- Document clearly in the Calibration Studio banner that legacy DX11 Exclusive Fullscreen can return black capture frames—recommend Borderless Windowed or DX12/Vulkan flip-model.
- If `presence-vision-sidecar.exe` is not installed (optional add-on), degrade gracefully with a clear *"Vision Sidecar Not Installed (Optional)"* badge without throwing errors.

## 4. Verification Gate
```bash
pnpm typecheck && pnpm test tests/v3/vision-supervisor.test.ts && pnpm build
```
