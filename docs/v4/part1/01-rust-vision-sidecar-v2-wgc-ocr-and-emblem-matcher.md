# Phase V4-01: Rust WGC Vision Sidecar v2 (Pixel Anchors, Burst OCR & 16x16 Emblem Matcher)

## 1. Objective & Scope
Upgrade `sidecar/presence-vision-sidecar` to **Vision Protocol v2**:
1. Capture target game windows read-only via **Windows.Graphics.Capture (WGC)** with zero DirectX/Vulkan hooking or overlay injection.
2. Evaluate lightweight **Pixel Anchor Probes** at low idle cadence (0.5–1 Hz, `< 1%` CPU on i7 12th Gen / RTX 3070 Ti class hardware).
3. Trigger **Transition-Driven Burst OCR** (Windows WinRT `OcrEngine`) with **HSV Color Masking** only when anchor states change—never continuous full-frame OCR.
4. Perform **16x16 HSV Histogram + dHash Rank Emblem Matching** for rank icons (e.g., VALORANT Ascendant/Immortal/Radiant badges, Overwatch Top 500, League Master+, Apex Predator).
5. Support an **offline frame replay mode** (`--replay-frame <png>`) so every V4 vision dossier can be tested deterministically in CI without launching a game.

## 2. Target Files & Structure
- `sidecar/presence-vision-sidecar/Cargo.toml` — Isolated Rust crate (`windows`, `serde`, `serde_json`, `image`)
- `sidecar/presence-vision-sidecar/src/protocol.rs` (< 220 LOC) — NDJSON stdin/stdout protocol v2 commands & events
- `sidecar/presence-vision-sidecar/src/wgc_capture.rs` (< 260 LOC) — Read-only WGC window capture by HWND/PID with resolution normalization (16:9 / 16:10 / 21:9 aspect-aware ROI projection)
- `sidecar/presence-vision-sidecar/src/hsv_mask.rs` (< 180 LOC) — HSV color-space filtering & contrast binarization before OCR
- `sidecar/presence-vision-sidecar/src/ocr_burst.rs` (< 200 LOC) — WinRT `OcrEngine` burst wrapper (3-frame majority vote, cooldown throttling)
- `sidecar/presence-vision-sidecar/src/emblem_matcher.rs` (< 240 LOC) — 16x16 downsampler, 64-bit dHash (Hamming distance) + 24-bin HSV cosine similarity scorer
- `sidecar/presence-vision-sidecar/src/official_shm.rs` (< 190 LOC) — Strict allowlisted read-only named shared memory reader (iRacing, Assetto Corsa/ACC, MumbleLink)
- `sidecar/presence-vision-sidecar/src/main.rs` (< 200 LOC) — Event loop + offline PNG replay CLI flag

## 3. NDJSON Protocol v2 Specification
All communication runs strictly over inherited `stdin`/`stdout` (zero network sockets).

**Request (Electron -> Rust):**
```json
{
  "v": 2,
  "id": "req-42",
  "cmd": "configure_profile",
  "targetPid": 14820,
  "packId": "valorant",
  "pollHz": 1.0,
  "anchors": [
    { "id": "loading_banner", "roi": [0.42, 0.04, 0.16, 0.05], "hsvRange": [[0, 0, 180], [180, 40, 255]], "minCoverage": 0.18 }
  ],
  "ocrRegions": [
    { "id": "map_name", "roi": [0.05, 0.06, 0.22, 0.06], "hsvMask": [[0, 0, 190], [180, 50, 255]], "triggerAnchor": "loading_banner" }
  ],
  "emblemProbes": [
    { "id": "lobby_slot_0", "roi": [0.12, 0.28, 0.035, 0.055], "emblemSet": "valorant_ranks_v2", "minScore": 0.82 }
  ]
}
```

**Event (Rust -> Electron):**
```json
{
  "v": 2,
  "event": "vision_tick",
  "tsMs": 1797351000123,
  "frameWidth": 1920,
  "frameHeight": 1080,
  "anchors": { "loading_banner": true },
  "ocr": { "map_name": { "text": "ASCENT", "confidence": 0.94 } },
  "emblems": { "lobby_slot_0": { "label": "immortal_3", "dhashDist": 6, "hsvSim": 0.91, "score": 0.89 } }
}
```

## 4. Aspect-Ratio & DPI Invariants
- All ROIs are defined in normalized `[x, y, w, h]` (`0.0..1.0`) coordinates relative to the 16:9 letterboxed/pillarboxed inner viewport.
- Automatically detect 21:9 ultrawide and 16:10 laptop panels (e.g., 2560x1600) and apply optional `anchorMode: "viewport_16_9" | "edge_left" | "edge_right" | "full_frame"` per ROI.
- Pause capture automatically when the game window is minimized or occluded (`IsIconic` / zero-size client rect), dropping CPU usage to ~0%.

## 5. Verification Gate
```powershell
cargo test --manifest-path sidecar/presence-vision-sidecar/Cargo.toml
cargo build --release --manifest-path sidecar/presence-vision-sidecar/Cargo.toml
pnpm run audit:safety
```
**Acceptance Criteria:**
- Emblem matcher achieves `>= 0.85` composite score on reference 16x16 rank badges and `< 0.55` on unrelated patches.
- HSV mask cleanly isolates white/gold/cyan HUD text on noisy backgrounds in unit tests.
- Sidecar exits cleanly within `< 300ms` on `stdin` EOF without leaving orphan threads.
