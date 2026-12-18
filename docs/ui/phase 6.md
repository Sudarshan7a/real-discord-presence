Save this as **`docs/ui/06-detection-hud-mini-mode-roi-and-wizards.md`** — the final UI specification phase. Feed it to your coding agent after Phase UI-05 passes its exit gates.

---

````markdown
<!-- 06-detection-hud-mini-mode-roi-and-wizards.md -->
# Phase UI-06 Specification: Live Detection HUD, Companion Mini-Mode (`360 × 210`), Cluster D ROI Studio, Setup Wizards & Release QA

**Target Deliverable:** Complete the V3 UI by shipping:

1. **Live Detection Control Bar** (docked `42px` bottom HUD inside `StatusBarSlot`) with Arbitrator layer telemetry, 90s Grace TTL countdown, `Manual Lock`, `Yield to Native`, and Rust sidecar status.
2. **Companion Mini-Mode (`360 × 210`)** — a dedicated, lightweight Always-on-Top Electron window running in `data-density="mini"`.
3. **Cluster D Visual ROI Calibration Studio** — a precision darkroom `<canvas>` editor for drawing normalized HUD boxes (`screen-edge` vs. `virtual-16x9` ultrawide math), testing live `Windows.Media.Ocr` / `rusto-rs` reads via the Rust sidecar, and exporting validated Zod overrides to `%APPDATA%\game-presence-emulator\packs\`.
4. **1-Click Setup & Health Wizards + Settings Panel** — guided `coss Dialog` flows for Valve GSI `.cfg`, Forza UWP loopback, Windows Admin-elevation parity, Quiet Hours / AFK, and scrubbed Debug Bundle export.
5. **Dev-Only Design Workbench & Final V3 Release QA Gates**.

**Handoff Rule for Coding Agent:**

- Strictly enforce all Section 3 invariants: loopback-only (`127.0.0.1`) wizard configs, zero process/memory intrusion or DX/Vulkan hooks, zero raw IPv4/private data in HUD or Debug Bundles, strict CSP (`style-src-elem 'self'`), and zero `dangerouslySetInnerHTML`.
- Keep every authored module under **300 LOC** and reuse `coss ui` primitives (`Toolbar`, `Dialog`, `Menu`, `Popover`, `SegmentedControl`, `Switch`, `Slider`, `Badge`, `Tooltip`) across every surface.

---

## 1. Phase Dependencies

No new npm packages are required for Phase UI-06. All interactive primitives (`coss ui`, `Animate UI`, `lucide-react`, `zustand`) and HTML5 `<canvas>` 2D APIs are already available.

---

## 2. Target Repository Layout (Phase UI-06 Scope)

```text
src/renderer/features/
├── hud/
│   ├── DetectionControlBar.tsx       # Docked 42px coss Toolbar inside StatusBarSlot
│   ├── ArbitratorStatusPill.tsx      # Winning layer (1-7), Cluster A-D dot, confidence & 90s Grace TTL
│   └── VisionSidecarPill.tsx         # Rust sidecar state (0 MB Idle / 0.25 Hz Active / Crash Backoff)
├── mini/
│   ├── CompanionMiniWindow.tsx       # Dedicated 360x210 Always-on-Top compact studio view (#/mini)
│   └── MiniQuickPresetMenu.tsx       # Lightweight coss Menu for 1-click activity/AFK switching
├── vision/
│   ├── RoiCalibrationStudio.tsx      # Darkroom workspace shell, game/frame loader, save override button
│   ├── RoiCanvasEditor.tsx           # Interactive <canvas> draw/drag/8-handle resize + virtual-16x9 guides
│   ├── RoiInspectorPanel.tsx         # Normalized x/y/w/h tabular-nums fields, Live OCR test & regex match
│   └── roiMath.ts                    # Pure TS coordinate math (screen-edge vs virtual-16x9 clamping)
├── wizards/
│   ├── SetupHealthWizard.tsx         # coss Dialog router for Valve GSI, Forza UWP & Elevation Parity
│   ├── ValveGsiWizardStep.tsx        # Safe 127.0.0.1 .cfg preview, write & live HTTP verification
│   ├── ForzaLoopbackWizardStep.tsx   # UWP AppContainer CheckNetIsolation diagnostic & UDP loopback test
│   └── ElevationHealthStep.tsx       # Windows Admin-elevation parity & Borderless Windowed checklist
├── settings/
│   └── SettingsDialog.tsx            # Theme, Density, Reduced Motion, Quiet Hours, AFK, Hotkeys & Debug Export
└── workbench/
    └── DsWorkbench.tsx               # import.meta.env.DEV-only QA inspector (3 themes, slow-mo, 19k FPS)
```
````

---

## 3. Live Detection Control Bar (`src/renderer/features/hud/`)

Mounts directly inside `StatusBarSlot` (`h-[42px] border-t border-border bg-sidebar px-3`) using `coss Toolbar` for full left/right arrow-key navigation.

### A. Left Zone — Active Telemetry & Arbitrator Pill (`ArbitratorStatusPill.tsx`)

Displays the live winner from the 7-level `PresenceArbitrator` in one scannable strip:

1. **Cluster Dot & Label:** 8px dot colored by `--cluster-a | b | c | d | manual` (subtle breathing opacity pulse ONLY when actively receiving live ticks—halts under `prefers-reduced-motion`):

- `Cluster A · Local API` (Emerald — CS2, Dota 2, LoL, War Thunder, Forza 6, BeamNG)
- `Cluster B · Log Tail` (Blurple — Roblox, PoE 2, Warframe, Tarkov, etc.)
- `Cluster C · Window / Mod` (Amber — Minecraft, WoW, GTA V/FiveM, etc.)
- `Cluster D · Vision OCR` (Cyan — Rust WGC/DXGI sidecar)
- `Manual Lock` / `Session Flow` (Neutral)

2. **Confidence & Layer Readout:** Clicking opens a compact `coss Popover` showing the live 7-level priority stack (`1. MANUAL_LOCK` → `7. SESSION_FLOW_FALLBACK`), highlighting the active winner, raw confidence (`0.90`, `1.00`), and last IPC flush latency in `font-mono tabular-nums`.
3. **90s Grace TTL Countdown Pill:** Whenever focus is lost or a loading screen triggers the 90-second anti-flicker grace window (`arbitrator.graceTtlEndsAtMs !== null`), display an inline Amber pill (`Holding Presence · 74s` via `<ElapsedTimer />` countdown) so the user knows Discord won't flicker.

### B. Center/Right Zone — Arbitrator Controls, Sidecar Pill & Health Alerts

Use `coss Group` + `GroupSeparator` for tactile desktop toggles:

1. **Manual Lock Toggle (`Mod+Shift+L`):**

- `Lock` / `Unlock` icon; active state switches to subtle primary/amber border + `"Locked"` label.
- While locked, auto-detections NEVER overwrite Discord RPC—instead `presenceBridge.ts` updates the single deduplicated `coss Toast` (`id: "presence-detected-offer"`) with `"Detected: [Game — Activity]"` + inline `Apply` and `Keep Lock` buttons.

2. **Yield to Native Toggle (`Mod+Shift+Y`):**

- Clears custom IPC immediately (`Layer 2: NATIVE_YIELD`) so native Discord Social SDK, Checkpoints, and Discord Quests operate unobstructed. Active state shows an Amber `"Yielded to Native"` badge.

3. **Vision Sidecar Telemetry Pill (`VisionSidecarPill.tsx`):**

- Only surfaces active capture metrics when a Cluster D title is active; otherwise reads crisp muted `Vision: Idle (0 MB)` so users immediately trust the zero-idle-RAM guarantee.
- Displays capture rate (`0.25 Hz`), dHash skip status, or exponential crash-backoff alert with a 1-click `Restart Sidecar` action.

4. **Conditional Health Warning Pill:**

- Appears in Amber ONLY when `arbitrator.adminElevationMismatch === true` or a configured Cluster A title lacks its local API bridge. Clicking opens `SetupHealthWizard` directly to the relevant diagnostic step.

5. **Settings Gear & Diagnostics Button:** Opens `SettingsDialog` (Quiet Hours, AFK automation, Theme/Density, Export Debug Bundle).

---

## 4. Companion Mini-Mode (`360 × 210` Always-on-Top Window)

### A. Window & Routing Architecture

- Electron spawns the Companion Mini-Mode `BrowserWindow` at fixed `width: 360, height: 210`, `resizable: false`, `frame: false`, `alwaysOnTop: true`, `maximizable: false`, loading the same renderer bundle at hash route `#/mini`.
- **Critical Memory & Startup Optimization:** When `window.location.hash === "#/mini"`, `App.tsx` sets `document.documentElement.dataset.density = "mini"` and mounts ONLY `CompanionMiniWindow` + `Providers` (it MUST NOT mount or hydrate the 19,000-game virtualizer, `fuzzysort` snapshots, or Flow Timeline).
- Syncs instantaneously with the main studio via the exact same `presenceBridge.ts` → `usePresenceStore` IPC stream.

### B. `360 × 210` Zero-Overflow Layout Contract

Every pixel matters at `360 × 210`—zero scrollbars allowed:

1. **Top Drag Bar (`h-[28px] px-2.5 flex items-center justify-between border-b border-border bg-sidebar [-webkit-app-region:drag]`):**

- Left: Cluster dot + abbreviated status (`LIVE · Cluster A` or `LOCKED` or `YIELDED`).
- Right (`[-webkit-app-region:no-drag]`):
- `Pin` toggle (`alwaysOnTop` on/off via `window.presenceApi.window.setMiniAlwaysOnTop`)
- `Maximize2` button (focuses/restores full Studio window)
- `X` button (closes Mini-Mode without quitting tray/main app).

2. **Presence Hero Strip (`flex-1 px-3 py-2.5 flex items-center gap-3 min-h-0`):**

- `48×48px` rounded-md game cover/artwork (`https://`-validated or monogram fallback) with small live indicator dot.
- Right column (`min-w-0 flex-1`):
- Game Title (`text-[13px] font-semibold truncate`)
- Active `details` (`text-xs text-muted-foreground truncate`)
- Active `state` + optional `(size/max)` (`text-[11px] text-muted-foreground/80 truncate`)
- Compact live `<ElapsedTimer />` (`text-[11px] font-mono tabular-nums text-foreground/90`).

3. **Bottom Quick Action Toolbar (`h-[40px] px-2.5 border-t border-border bg-sidebar/80 flex items-center justify-between`):**

- `coss Toolbar` containing 4 crisp tactile controls:

1. **Manual Lock** toggle (`Lock` icon, `size="sm"`)
2. **Yield to Native** toggle (`ShieldCheck` / `Radio` icon, `size="sm"`)
3. **Quick Switch (`MiniQuickPresetMenu.tsx`)**: `coss Menu` listing the active game's top 6 activities + `Quick-AFK` + `Recent Games` for 2-click switching without leaving a game.
4. **Clear Presence** icon button (`PowerOff`, muted hover-destructive).

---

## 5. Cluster D Visual ROI Calibration Studio (`src/renderer/features/vision/`)

Accessible via `Mod+3` (`nav.roiStudio`). Styled as a calm, high-contrast darkroom surface (`bg-background` with deep matte canvas surround `bg-black/60`) so HUD screenshots stand out clearly without UI glare.

### A. Top Darkroom Toolbar

- **Target Game Selector:** `coss Select` listing Cluster D games + any pack supporting Vision OCR overrides.
- **Frame Source Controls:**
- `Capture Live Game Frame` (`Camera` icon) — invokes `window.presenceApi.vision.captureCalibrationFrame(gameId)` via the Rust WGC/DXGI sidecar (returns a safe in-memory PNG/WebP buffer converted to a revoked `blob:` URL; zero disk clutter).
- `Load Screenshot` (`ImagePlus` icon) — opens native Main-process file dialog (`png`, `jpg`, `webp`) so users can calibrate offline from saved ultrawide/16:9 captures.

- **Aspect-Ratio Coordinate Mode (`coss SegmentedControl`):**
- `screen-edge` — ROI coordinates normalized (`0.0–1.0`) against full monitor width/height (for HUD elements pinned to physical ultrawide edges).
- `virtual-16x9` — ROI coordinates normalized against the centered 16:9 safe box inside 21:9/32:9 monitors. When enabled on an ultrawide image, draw crisp dashed cyan guide rails (`--cluster-d`) marking the virtual 16:9 safe zone.

- **Save Override (`coss Button` `variant="default"`):** Validates the ROI definition against the shared V3 Zod schema and saves strictly to `%APPDATA%\game-presence-emulator\packs\<gameId>.json` via Main IPC, firing an `anchoredToastManager` `"Override saved & hot-reloaded"` confirmation.

### B. Interactive `<canvas>` ROI Editor (`RoiCanvasEditor.tsx` & `roiMath.ts`)

- Render the reference screenshot fitted cleanly with `devicePixelRatio` scaling so 1px ROI outlines and crosshair guides stay razor-sharp on 125%/150%/200% Windows DPI displays.
- **Direct Manipulation:**
- Click-and-drag on empty canvas to draw a new named ROI box.
- Drag inside an existing ROI box to move; drag any of the 8 corner/edge handles (`8×8px` crisp squares) to resize.
- Hold `Shift` for fine 1px pixel-snapping; support `Arrow` keys (`1px` nudge) and `Shift+Arrow` (`10px` nudge) when an ROI box is selected for full keyboard precision.
- Clamp all coordinates cleanly within `[0.0, 1.0]` inside `roiMath.ts` (pure functions, 100% unit-testable with Vitest).

- **Live Coordinate HUD Overlay:** Floating corner readout (`font-mono tabular-nums text-[11px]`) displaying `Frame: 3440×1440 (21:9) · X: 0.042 Y: 0.881 W: 0.195 H: 0.048`.

### C. Right ROI Inspector & Live OCR Test Panel (`RoiInspectorPanel.tsx`)

- List of named ROIs in the current pack (e.g., `zone_banner`, `boss_nameplate`, `match_state`) with color-coded badges, visibility eye toggle, and delete button.
- Editable normalized coordinate fields (`X`, `Y`, `W`, `H` in `font-mono tabular-nums`), `anchorMode` (`screen-edge` | `virtual-16x9`), `ocrEngine` (`windows-ocr` | `rusto-ppocr`), `dHashThreshold` slider, and `regexPattern` input with real-time syntax validation (guard against catastrophic backtracking / invalid regex).
- **`Test Live OCR` Button:** Sends the active ROI box + frame to `presence-vision-sidecar.exe` over NDJSON stdio and renders:
- Raw OCR text output (monospace block, selectable, zero `innerHTML`)
- Match badge (`Matched: "Stygian Onslaught · Dire"` in Emerald, or `No Regex Match` in Amber)
- Sidecar latency (`e.g. 14.2 ms`) and 64-bit dHash hex readout.

---

## 6. 1-Click Setup & Health Wizards + Settings (`wizards/` & `settings/`)

### A. Guided `coss Dialog` Health Wizards (`SetupHealthWizard.tsx`)

All three wizards follow a strict **Inspect → Preview → Apply → Verify** pattern so users stay 100% in control of every file/system action:

1. **Valve GSI `.cfg` Wizard (CS2 & Dota 2 — Cluster A):**

- Step 1: Displays detected Steam `csgo/cfg` and `dota/cfg` paths (with manual Browse fallback).
- Step 2: Shows the exact read-only preview of `gamestate_integration_presence_emulator.cfg` confirming **`"uri" "http://127.0.0.1:<port>"`** (loopback strictly enforced).
- Step 3: 1-click `Install .cfg` button → Main IPC writes file → live badge confirms `"Config verified — listening on 127.0.0.1"`.

2. **Forza Horizon 6 UWP Loopback Wizard (Cluster A):**

- Explains in plain language why Windows Store/UWP games block local `127.0.0.1` UDP telemetry by default.
- Displays live `CheckNetIsolation` loopback status + exact Forza Data Out settings (`IP: 127.0.0.1`, `Port: <configured>`).
- Offers 1-click guided loopback exemption command / copyable PowerShell command + live UDP packet listener indicator (`Waiting for packets...` → `Telemetry Receiving · 60 Hz`).

3. **Elevation Parity & Borderless Health Wizard:**

- Explains Windows UIPI / Admin-elevation parity when a game runs as Administrator while Presence Emulator runs non-elevated.
- Displays a clean Pass/Warn checklist:
- Process Elevation Match (`Pass` / `Warn`)
- Discord IPC Pipe Accessible (`\\.\pipe\discord-ipc-0`)
- Game Display Mode (`Borderless Windowed` recommended for WGC Cluster D — explicitly notes zero game hooks/injection used).

### B. Unified Studio Settings Dialog (`SettingsDialog.tsx`)

Organized into 4 clean vertical tabs inside a `coss Dialog` (`max-w-[680px]`):

1. **Appearance:** Theme `SegmentedControl` (`Obsidian` / `Pure OLED` / `Discord Slate`), Density (`Comfortable` / `Compact`), Motion (`System` / `Reduced` / `Full`), Launch to System Tray toggle.
2. **Automation & Quiet Hours:** Quiet Hours schedule (start/end time + mute/clear behavior), AFK Auto-Switch minutes slider (`coss Slider` + `tabular-nums`), Default `status_display_type`, Global Hotkey viewer/rebinder.
3. **Detection & Packs:** Passive cluster master switches (Cluster A / B / C / D), Open `%APPDATA%\game-presence-emulator\packs\` folder button, Reload Packs button, Run `validate:packs` summary status.
4. **Diagnostics & Privacy:**

- **Privacy Guarantees Card:** Explicit checklist confirming local IPC only, zero memory access, IPv4 redaction active, and zero cloud telemetry.
- **`Export Debug Bundle` Button:** Generates a redacted diagnostic `.zip`/`.json` via Main IPC (strictly stripped of raw IPv4s, OS usernames, and private chat) and fires an `anchoredToastManager` `"Bundle exported"` confirmation.

---

## 7. Dev-Only Design Workbench (`workbench/DsWorkbench.tsx`)

Gated strictly behind `if (import.meta.env.DEV)` (100% tree-shaken out of production NSIS / portable `.exe` builds) and opened via `#/workbench` or a dev-only `Ctrl+Shift+D` shortcut:

- **Theme & Density Matrix:** Side-by-side live preview cards locked to `obsidian`, `oled`, and `discord-slate` simultaneously so border contrast and specular rims can be audited at a glance.
- **Slow-Motion Physics Inspector:** Temporary `<AnimateUIProvider tempo={3}>` toggle (3× slower springs) to inspect Dialog, Popover, Tabs, and Modifier Pill transitions frame-by-frame for layout jumps or double animations.
- **Arbitrator & Toast Simulator:** 1-click buttons to fire mock Cluster A/B/C/D detections, trigger 90s Grace TTL countdowns, simulate `MANUAL_LOCK` deduplicated toasts, trigger `Solo-Lock` guards, and simulate Admin-elevation mismatch warnings.
- **19,000-Row Virtualizer & `Ctrl+K` Benchmark:** Displays live `fuzzysort.go` latency (`ms`) and DOM node count (`< 60`) while scrolling synthetic 19,000-game datasets.

---

## 8. Final V3 UI Release QA Gates (Sign-Off Checklist)

Every single gate below MUST pass before tagging **v3.0.0**:

- [ ] **Security & Anti-Cheat (`pnpm run audit:safety`):** 100% green — zero forbidden Win32/memory/hook tokens, zero `dangerouslySetInnerHTML`, zero `0.0.0.0` binds, zero non-`https://` URLs, zero CSP console violations across Main Studio and Mini-Mode.
- [ ] **Type Safety & Hygiene:** `pnpm run typecheck` passes under `strict: true`; every authored UI file is `< 300 LOC`; `pnpm-lock.yaml` has zero duplicate `@base-ui/react` or `react` versions.
- [ ] **3-Theme Visual Audit:** Verified **Obsidian**, **Pure OLED** (`#000000` canvas + crisp 1px luminous rims), and **Discord Slate** plus all 3 isolated Discord Live Preview modes (**Ash / Dark / Onyx**) with APCA/WCAG AA text contrast.
- [ ] **Companion Mini-Mode (`360 × 210`):** Zero horizontal/vertical scrollbars, zero text clipping at 100%, 125%, and 150% Windows DPI scaling, Always-on-Top pin persists, and RAM footprint stays minimal.
- [ ] **Cluster D ROI Studio:** Drawing, dragging, resizing, keyboard nudging, `screen-edge` ↔ `virtual-16x9` guide switching, Live OCR test, and `%APPDATA%\packs\` Zod-validated export + hot-reload all succeed end-to-end.
- [ ] **Setup Wizards:** Valve GSI `.cfg` writes strictly `127.0.0.1`; Forza UWP loopback diagnostic runs cleanly; Elevation Parity warning reflects real Main-process detection.
- [ ] **Full Keyboard & Reduced Motion Walkthrough:** Complete user journey (search `Ctrl+K` → select game → compose activity with modifiers → apply presence → reorder Flow Timeline → lock/yield in HUD → open Settings) completed with keyboard only, and verified clean under Windows `prefers-reduced-motion: reduce`.
- [ ] **Windows Packaging Smoke Test:** Production `pnpm run build` + `electron-builder` produces working NSIS installer and portable `.exe` with local WOFF2 fonts bundled, `DsWorkbench` stripped, and optional `sidecar/presence-vision-sidecar.exe` intact.

```

---

All 6 UI specification files are now complete:
1. `docs/ui/01-renderer-scaffold-and-csp.md`
2. `docs/ui/02-design-system-themes-and-motion.md`
3. `docs/ui/03-studio-shell-store-and-actions.md`
4. `docs/ui/04-virtual-library-and-command-palette.md`
5. `docs/ui/05-stage-composer-preview-and-flow-timeline.md`
6. `docs/ui/06-detection-hud-mini-mode-roi-and-wizards.md`

<FollowUp label="Want a master docs/ui/README.md handoff index with copy-paste prompts for your coding agent?" query="Create docs/ui/README.md as a master index of all 6 UI phases with a phase-by-phase checklist, shared conventions summary, and copy-paste starter prompts to feed each file cleanly to an AI coding agent."/>

```
