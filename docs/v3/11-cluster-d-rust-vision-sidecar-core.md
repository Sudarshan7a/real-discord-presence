# Phase V3-11: Optional Cluster D Rust Vision Sidecar (`presence-vision-sidecar.exe`)

## 1. Scope & Non-Goals
- **In Scope:**
  - Create an isolated Rust workspace (`sidecar/presence-vision-sidecar`) compiling a compact standalone binary (`~5–9 MB`, 0 MB RAM when idle/unused).
  - Capture target game HWND passively via `windows-capture` (**Windows Graphics Capture (WGC)** primary with Windows 11 yellow-border suppression; **DXGI Desktop Duplication** secondary fallback).
  - Enforce strict **0.2–0.33 Hz** (every 3–5 seconds) polling that pauses immediately when the game loses foreground focus or minimizes.
  - Implement a **Two-Stage Vision Pipeline**:
    - **Stage 1 (Sub-ms):** Perceptual `dHash` on tiny static UI anchor crops; skip Stage 2 whenever Hamming distance `<= 2`.
    - **Stage 2 (Cropped HUD OCR):** 2x upscaled grayscale contrast-normalized crop -> `Windows.Media.Ocr` (0 MB bundled, system language packs) primary, with optional pure-Rust `rusto-rs` PP-OCRv6 Tiny INT8 fallback when confidence `< 0.75`.
  - Support normalized `[0..1]` ROI rectangles with both `screen-edge` and `virtual-16x9` ultrawide layout anchors + adaptive vertical-drift tolerance + multi-locale fuzzy string matching (normalized Levenshtein `>= 0.80`).
  - Expose a clean line-delimited **NDJSON `stdin`/`stdout` control protocol** (`start`, `pause`, `resume`, `grab_frame`, `stop` -> `ready`, `detection`, `frame`, `heartbeat`, `error`).
- **Non-Goals:** Do not wire the Electron supervisor or ROI Calibration UI yet (Phase V3-12).

## 2. Exact File Delta
- **CREATE** `sidecar/presence-vision-sidecar/Cargo.toml` — Dependencies: `windows-capture`, `windows` (WinRT `Windows.Media.Ocr`), `serde`, `serde_json`, `image`, `strsim`.
- **CREATE** `sidecar/presence-vision-sidecar/src/main.rs` (<180 LOC) — NDJSON stdio command loop and clean shutdown.
- **CREATE** `sidecar/presence-vision-sidecar/src/capture.rs` (<220 LOC) — WGC HWND capture + DXGI fallback + single-frame `grab_frame` for calibration.
- **CREATE** `sidecar/presence-vision-sidecar/src/roi.rs` (<180 LOC) — `screen-edge` vs. `virtual-16x9` coordinate projection across 16:9, 16:10, 21:9, and 32:9 monitors.
- **CREATE** `sidecar/presence-vision-sidecar/src/pipeline.rs` (<250 LOC) — Stage 1 `dHash` pre-filter + Stage 2 2x grayscale contrast upscale + WinRT OCR + Levenshtein locale matcher.
- **CREATE** `sidecar/presence-vision-sidecar/tests/roi_and_ocr.rs` — Unit tests verifying 1080p/1440p/21:9 ROI math, `dHash` skip behavior, and fuzzy locale matching.

## 3. Anti-Cheat & Security Invariants
- **ZERO INJECTION:** Strictly passive OS compositor capture (same OS API surface as OBS/Discord). Never open game handles with `PROCESS_VM_READ`, never inject DLLs, never hook DirectX/Vulkan swapchains.
- **GPU Scheduling Safety:** Run OCR inference on CPU over tiny cropped HUD banners at `0.2–0.33 Hz` to prevent frame-pacing interference on 100%-utilized GPUs.

## 4. Verification Gate
```bash
cargo test --manifest-path sidecar/presence-vision-sidecar/Cargo.toml
cargo build --release --manifest-path sidecar/presence-vision-sidecar/Cargo.toml
```
