# 01 · Complete User Guide & Every Feature Explained

This guide walks through every panel, colored indicator, button, wizard, automation loop, and keyboard shortcut inside **Presence Studio**, illustrated with captures from the built Electron app.

![Presence Studio 3-Pane Workspace](./screenshots/01-studio-main-view.png)

---

## 1. The Left Sidebar: Colored Dots, Badges & Filters

When you look down the left game list (or switch to Cover-Art Grid with `Ctrl+G`), games show **colored dots** in the list and compact **Cluster Pills** on cover cards. Every color tells you *how* Presence Studio detects what you are doing in that game:

| Visual Dot in Sidebar | Color Token | Card Pill | Meaning | How It Detects Automatically | Confidence & Setup Requirements |
|---|---|---|---|---|---|
| **Green dot** | `--cluster-a` | `API` | **Cluster A · Official Local API** | Reads official localhost telemetry pushed or exposed by the game itself (`127.0.0.1` Valve GSI HTTP `:3713`, Riot Live Client `:2999`, War Thunder `:8111`, Forza UDP `:8001`, BeamNG OutGauge UDP `:4444`). | **1.00** (highest). Requires the game running locally. CS2/Dota 2 need the 1-click **Valve GSI Setup Wizard** once; Microsoft Store Forza needs the **Forza Loopback Wizard** once. |
| **Blue-Indigo dot** | `--cluster-b` | `LOG` | **Cluster B · Read-Only Log Tail** | Watches the game's plain-text log file on disk (`Player.log`, `Client.txt`, `EE.log`, Roblox logs) in non-locking read-only mode (`'r'`) and merges rapid bursts over `2,000 ms`. | **0.85**. Just play normally with game logging enabled. Supports BloxstrapRPC JSON lines for Roblox. |
| **Yellow-Amber dot** | `--cluster-c` | `MOD` | **Cluster C · Window Title & Mod Bridge** | Checks 3 lightweight signals in order: optional mod JSON files (`%APPDATA%/game-presence-emulator/bridges/*.status.json` or `LocalAppData`), CitizenFX FiveM/RedM logs (raw IPs automatically stripped), or the Windows titlebar text. | **0.80**. Window-title games work out of the box; mod-bridge games react to lightweight mod status files without any memory hacks. |
| **Cyan dot** | `--cluster-d` | `OCR` | **Cluster D · Passive Vision OCR & Emblems** | Spawns the Rust `presence-vision-sidecar.exe` **only when a Cluster D game is running AND its window is in focus** (`0 MB` idle RAM otherwise). Grabs single Windows Graphics Capture frames and reads cropped HUD regions via HSV pixel anchors, WinRT OCR, or 16×16 emblem matching. | **0.75** with **2-tick Arbitrator hysteresis** so brief loading flashes do not flicker your status. Game should run in **Borderless Windowed** mode (not exclusive fullscreen). Boxes can be adjusted in **Vision ROI Studio (`Ctrl+3`)**. |
| **No dot in sidebar** (Gray dot + `Manual / Flow` pill in Stage/Bottom bar) | `--cluster-manual` | `MANUAL` | **Manual Flow & 25k Discord Catalog** | No automatic game hook required. Uses curated manual packs (`E_MANUAL_FLOW`), 12 Universal Genre Archetypes, your Custom App IDs, or any of the ~19k–25k+ Discord Detectable Catalog titles. | Driven directly by **Stage Composer** (`Ctrl+1`) and **State Flow Timeline** (`Ctrl+2`). Always requires Discord Desktop open on Windows. |

### Sidebar Badges, Filter Chips & Buttons

- **Filter Chips (`LibraryToolbar`):** `All`, `Curated` (handcrafted packs with tailored copy/activities), `Auto` (games with A/B/C/D automatic detection), `Pinned` (starred favorites via right-click or card pin button), `Running` (currently detected on Windows), `Recent` (recently used or stub-played), and `25k+` (full synced Discord catalog).
- **Tier Badges (`VirtualSidebarList` / `GameCoverCard`):** `Pinned` (amber star), `Custom` (your custom/user override packs), `Curated`, `Archetype` (12 genre fallbacks like FPS, MOBA, Extraction, Racing), and `Catalog` (synced from Discord).
- **`+` Add Game / Import `.crp`:** Create a brand-new custom game profile with your own Discord Application ID, executable name, details/state text, or import legacy CustomRP `.crp` XML files (`parseCrpXml`).
- **Scan Local Apps (`Scan` icon):** Scans local install/app paths (`rescanLocalGames`) and suggests matching games on your PC.
- **Cover-Art Grid (`Ctrl+G`):** Switches the stage into a visual launcher grid with cover art / monograms and cluster badges.

---

## 2. Stage Composer (`Ctrl+1`): Crafting Your Status Card

1. **Stage Header:** Displays the active game icon, game name, Cluster dot + badge (`Cluster A · Official API`, `Manual / Flow`, etc.), and a **Pin** toggle.
2. **Value Pillar Filter (`Endgame`, `Story`, `Farming`, `Co-op`, `Chill`):** Filters or highlights activity presets by social mood so you don't scroll endlessly.
3. **Activity Cards:** Clicking any activity card populates your template slots and updates the right-hand **Live Discord Preview** immediately.
4. **Modifier Pill Group & Solo-Lock:**
   - Modifiers append flavor tags, difficulty tiers, or playlist markers to your Details/State lines.
   - **Solo-Lock (`soloRequired`):** Certain solo challenges (e.g., *Fearless V* or *Solo Flawless*) turn on Solo-Lock. When enabled, Party Size forces **`1 / 1`** (solo) or omits public squad join counts so your card never contradicts the activity!
5. **Custom Slot Text (`Details` / `State`) & Privacy Guard:**
   - Discord hard-caps `details` and `state` at **128 characters** and minimum **2 characters** (single characters like `A` are padded cleanly).
   - **Raw IPv4 Redaction Guard:** If you paste or type a raw IPv4 address (like `192.168.1.50`), `containsRawIpv4` triggers an inline warning so you never leak a home IP or private server address onto Discord.
6. **Dynamic Template Tokens (`{{slot}}`, `{{time}}`, `{{date}}`):** Presets interpolate `{slotKey}` variables plus live `{{time}}` (local `HH:MM`) and `{{date}}`, which `PresenceManager` refreshes automatically every 60 seconds when used.
7. **Primary Action Row:**
   - **Apply Presence (`Ctrl+Enter`):** Pushes your Stage draft live to Discord immediately (and passes your Advanced RPC & Timer overrides through `arbitrator:setManualActivity`).
   - **Add to Flow:** Appends the currently composed preset straight onto your **State Flow Timeline**.
   - **Clear Presence (`Ctrl+Shift+Backspace`):** Clears the Rich Presence card cleanly.

---

## 3. Advanced RPC, Links & Timers Drawer

![Expanded Advanced RPC, Links & Timers Drawer](./screenshots/02-advanced-rpc-drawer.png)

Inside Stage Composer below the Party Size controls is a collapsible drawer labeled **`Advanced RPC, Links & Timers`**:

1. **Friend-List Display Mode (`status_display_type`):**
   - Controls *which line* Discord shows right next to *"Playing ..."* in your friends' member list:
     - `0` — Show **Game Name** (default Discord behavior)
     - `1` — Show **State line** (`"Ranked Solo/Duo"`, `"Floor 12-3"`, etc.)
     - `2` — Show **Details line** (`"Raid: Salvation's Edge"`, `"Abyss 36★"`, etc.)
2. **Clickable Artwork & Text Links (`https://` only):**
   - `details_url`, `state_url`, `large_url`, `small_url`: When set to a valid `https://...` URL, clicking that text or artwork in Discord opens the link. Non-HTTPS schemes (`http://`, `javascript:`, `file://`) are strictly blocked both in the UI (`validateOptionalHttpsUrl`) and backend sanitizer.
3. **Custom Artwork Keys & Animated WebP / AVIF / GIF:**
   - Override `large_image` or `small_image` with either a Discord Developer Portal asset key or an `https://` direct image / animated `.webp` / `.avif` / `.gif` URL.
4. **Up to 2 Custom Clickable Buttons:**
   - Each button accepts a **1–32 character label** and a strict **`https://` URL**.
   - **Crucial Discord quirk:** **Discord intentionally hides Rich Presence buttons from *your own* client preview and self-card!** Your friends see the clickable buttons; you only see them simulated in Presence Studio's right-hand Live Discord Preview.
5. **Timer Modes:**
   - `elapsed` (**Session Elapsed**): Keeps counting up from when your session started.
   - `step` (**Activity / Step Elapsed**): Resets to `00:00 elapsed` each time you apply a new activity or advance a Flow step.
   - `countdown` (**Time Remaining**): Shows `"XX:XX left"` by setting Discord's `timestamps.end = now + durationMinutes * 60` (you configure the countdown minutes right in the drawer).
   - `none` (**Hidden**): Sends no timestamps to Discord.

---

## 4. "The Bridge" (`Console Bridge`) vs Local Process Stub ("Last Played")

Why are there *two* controls inside **Stub & Bridge Controls** on Stage Composer? Because **Discord Desktop splits "Rich Presence Card" and "Registered Game / Last Played" into two separate systems**:

| Feature | Regular Pipe RPC Only | Engine A: Local Process Stub (Opt-In Rust) | Engine B: Console Bridge ("The Bridge") |
|---|---|---|---|
| **Live Rich Presence Card (Details, Art, Timers, Buttons)** | Yes (`SET_ACTIVITY`) | Yes (`pid` bound to stub) | Yes (instant `LOCAL_ACTIVITY_UPDATE`) |
| **Turns Discord Registered Games Green / Records "Last Played"** | **No** (Discord RPC pipes never write `RunningGameStore`) | **Yes** on verified Win32 signatures after **`02:00` (`120s`)** | **Yes** for **100%** of games **immediately (<50 ms)** |
| **Safe with Kernel Anti-Cheat (Vanguard, EAC, BattlEye, ACE, FACEIT) or Empty Exes (`Marathon.exe`)** | Yes (pipe only) | Intentionally **blocked** by `StubSafetyPolicy` for your account safety -> falls back to Pipe RPC | **Yes** (no executable spoofed on disk; runs purely inside Discord Desktop's store) |
| **Switch Speed** | ~15.5s trailing IPC coalescer | ~15.5s coalescer + ~500 ms process spawn | **Instant (<50 ms)** — bypasses named-pipe rate coalescer |

### How to Use "The Bridge" (Recommended when you want instant switching + Last Played)
1. **One-time Discord Setup:** Fully quit Discord (right-click tray icon -> Quit Discord). Open `%APPDATA%\discord\settings.json` and add `"DANGEROUS_ENABLE_DEVTOOLS_ONLY_ENABLE_IF_YOU_KNOW_WHAT_YOURE_DOING": true`, then reopen Discord. *(Presence Studio can't and won't edit Discord's own files for you.)*
2. Click **Copy Console Bridge Snippet** inside Stage Composer (`StubHistoryControls`). Notice Presence Studio already started a localhost-only WebSocket server (`ws://127.0.0.1:23210`, fallback `43210`) locked by a random per-session token.
3. Click inside Discord Desktop -> press **`Ctrl+Shift+I`** -> click the **Console** tab -> paste -> press **Enter**.
   - If Chrome/Electron prints *"Allow pasting"*, type `allow pasting`, press Enter, and paste again.
4. The status badge inside Presence Studio flips to **`Console Bridge: Connected (<gameId>)`**. Now switching games or clicking Apply updates Discord instantaneously and marks the game in Discord's Running Game store cleanly.
5. **Turning it off cleanly:** Close Discord, reload DevTools (`Ctrl+R`), or type `window.__gpeBridgeStop()` in Discord's console to restore every original getter and dispatch a clean stop event.

### How to Use Local Process Stub (Zero DevTools edit needed, Opt-In)
1. Toggle **Sync "Last Played" History** ON inside Stage Composer.
2. Select a game (with a supported safe Win32 signature — if multiple `.exe` targets exist in the catalog, choose via the **Executable Variant** dropdown) and click **Apply Presence**.
3. If `StubSafetyPolicy` approves it (real game isn't running, no elevation mismatch, no active kernel anti-cheat service), Presence Studio stages our **107 KB** Rust `presence-stub.exe` as that executable name under `%LOCALAPPDATA%\game-presence-emulator\stubs\`, launches it at 0% CPU, binds its PID to `SET_ACTIVITY`, and starts a **`02:00` countdown**.
4. Once `02:00` passes (`HISTORY_ELIGIBLE_MS = 120,000 ms`), Discord registers it in Activity History. Use **Clear Stub Cache** anytime to delete staged stub executables when inactive.

---

## 5. State Flow Timeline (`Ctrl+2`): Automated Playlists & Jitter

![State Flow Timeline Workspace](./screenshots/04-state-flow-timeline.png)

Think of **State Flow Timeline** (`Ctrl+2` or the Stage/Flow toggle in Stage Header) as a **live Rich Presence storyboard / playlist**. Instead of manually clicking a new preset every 15 minutes during a long session, you string together ordered steps like:
`Lobby / Queue (3 min)` -> `In Match — Act II (14 min)` -> `Boss / Extraction (8 min)` -> `Post-Match Summary (4 min)`.

- **Reorder by Dragging:** Grab any card in the horizontal track (`FlowStepNode`) and drag it left or right.
- **Edit Any Step (`FlowStepEditorPopover`):** Click the edit icon on a step to configure:
  - **Base Duration (minutes):** How long to stay on this step before advancing (`1+` min in the Studio timeline, and clamped cleanly in backend flow execution).
  - **Human Timing Jitter (`±20%`):** Randomizes each step's real dwell time (`80%` to `120%` in the Studio flow engine) so transitions look natural rather than robotic (`computeJitteredDurationMs`).
  - **Auto-Step Counter (`autoStep`):** Automatically increments numeric/fraction text inside slots on each pass (`Run 1/3` -> `2/3` wrapping back cleanly to `1/3`, `Boss 2 of 4`, or trailing numbers like `Floor 12-1` -> `Floor 12-2`).
- **Loop Toggle:** Continuously repeats from the last step back to Step 1 until you click **Stop Flow** or launch a real auto-detected game.
- **How Flow Interacts With Detectors:** Flow runs at **Priority Level 7** (the lowest layer of the 7-Level Arbitrator). If you have a Flow running and launch CS2 (Cluster A) or VALORANT (Cluster D), live telemetry automatically takes priority without you stopping the Flow!

---

## 6. Bottom Control Bar, 7-Level Arbitrator, V4 Inspector & Vision ROI Studio

![7-Level Priority Arbitrator Popover and V4 Live Signal Inspector](./screenshots/03-arbitrator-and-v4-inspector.png)

### Bottom HUD (`DetectionControlBar`)
- **Left Pill — 7-Level Arbitrator (`ArbitratorStatusPill`):** Click to open a popover showing which of the 7 layers currently owns Discord (`1. Manual Lock`, `2. Yield to Native`, `3. Cluster A`, `4. Cluster B`, `5. Cluster C`, `6. Cluster D`, `7. Flow Fallback`), plus the 15s IPC coalesce countdown and quick toggles:
  - **Manual Lock (`Ctrl+Shift+L`):** Freezes your manually composed status so detectors cannot overwrite it; incoming detections appear cleanly as a **Pending Detection Offer** toast with *Apply* / *Dismiss*.
  - **Yield to Native (`Ctrl+Shift+Y`):** Automatically pauses emulator output whenever the real game already runs its own official Rich Presence or Discord Quest session.
- **Center Strip — Active State Banner & Quick Controls:** Shows the active game, live `Details · State`, elapsed timer, quick **Apply**, **Clear**, and **Mini-Mode (`Ctrl+Shift+M`)** button.
- **Right Side:**
  - **Vision Sidecar Pill (`VisionSidecarPill`):** Shows `Idle (0 MB)` until a Cluster D game is running and focused, or `WGC Active (pid)` when live OCR/anchor scanning is active.
  - **Inspector (`Ctrl+Shift+I`):** Opens the **V4 Live Signal Inspector** drawer.

### V4 Live Signal Inspector (`Ctrl+Shift+I`)
- Shows live `C1`–`C6` channel weights (`C1 Local API 1.00`, `C5 Mod Bridge 0.92`, `C2 Log FSM 0.85`, `C3 Save Watcher 0.80`, `C4 Vision FSM 0.75`, `C6 Escalation 0.70`), active fused field provenance, and the rolling signal event stream.
- **Prestige Gate Control (`strict` / `balanced` / `off`):** Prevents low-tier / early-game ranks from showing cluttered rank badges while automatically promoting notable ranks/achievements (e.g., Mythic+, Diamond/Immortal+, high MR/Trailblaze/Inter-Knot) once earned.
- **Privacy-Safe Export (`sanitizeInspectorExport`):** Exports diagnostics with user paths and secrets scrubbed.

### Vision ROI Calibration Studio (`Ctrl+3`)

![Vision ROI Calibration Studio](./screenshots/05-vision-roi-studio.png)

For any **Cluster D** game (or any game you want visual HUD rules for):
1. Press `Ctrl+3` to open **Vision ROI Studio**.
2. Click **Grab WGC Frame** (captures the game window if running) or **Load PNG** (test cleanly offline using any 16:9 screenshot).
3. Drag and resize color-coded bounding boxes (**Green** = OCR text box, **Amber** = HSV pixel color anchor, **Blue** = 16×16 Emblem probe). Coordinates are stored resolution-independently (`0.0` to `1.0` normalized `LayoutAnchor` coordinates — `LeftTop`, `Center`, `RightBottom`, etc. — so 1080p rules scale cleanly to 1440p and 4K!).
4. Type test regex patterns (validated live against catastrophic backtracking), run **Test Rule Now**, and click **Save Override to User Pack** to write your calibrated rule to `%APPDATA%\game-presence-emulator\packs\`.

---

## 7. Wizards, Settings, Command Palette, Mini-Mode & Shortcuts

- **Setup & Health Wizards (Click the Titlebar IPC pill `discord-ipc-0` -> *Detection & Packs* tab):**
  - **Elevation Parity Check (`ElevationHealthStep`):** Detects if Discord Desktop is running as Administrator while Presence Studio runs as standard user (which makes Windows UIPI block named pipes with `EACCES`). Also surfaces directly in the bottom HUD if mismatched.
  - **Valve GSI 1-Click Installer (`ValveGsiWizardStep`):** Writes `gamestate_integration_gpe.cfg` cleanly into your CS2 or Dota 2 `cfg/` directory for localhost `:3713` telemetry.
  - **Forza UWP Loopback Helper (`ForzaLoopbackWizardStep`):** Checks Windows AppContainer exemption for Microsoft Store Forza Horizon and gives you the exact `CheckNetIsolation` command if missing.

![Settings & Setup Wizards Dialog](./screenshots/07-settings-and-wizards.png)

- **Command Palette (`Ctrl+K`):**
  - Type plain text to search games, commands, activities, or flows (`Shift+Enter` applies immediately).
  - Prefix **`>`** for studio commands only (`>toggle lock`, `>cycle theme`, `>debug bundle`).
  - Prefix **`@`** for Live Auto-detected games (`@cs2`, `@valorant`).
  - Prefix **`/`** for current game activities (`/`).

![Command Palette Overlay](./screenshots/06-command-palette.png)

- **Interactive Guided Onboarding Tour (`F1` or Titlebar `Tour` button):**

![Guided Onboarding Spotlight Tour](./screenshots/08-guided-onboarding-tour.png)

- **Settings Dialog (gear icon in bottom-right or clicking IPC pill in Titlebar):**
  - Discord Preview theme (**Dark**, **Ash**, **Onyx**), Studio UI theme (**Obsidian**, **Pure OLED**, **Discord Slate**), UI density (**Cozy** / **Compact**), Reduced Motion.
  - **Start on Boot**, **Minimize to System Tray**, **Launch Minimized**, **Global Toggle Hotkey**, **Global AFK Hotkey**.
  - **Quiet Hours (`HH:MM`–`HH:MM`):** Automatically pause/suppress presence during scheduled hours.
  - **Windows Idle AFK:** Automatically swap to custom `"AFK"` copy or pause after *N* minutes of Windows inactivity (`powerMonitor.getSystemIdleTime()`).
  - **Conflict Pause:** Pause automatically if specific real game processes (`tasklist`) are detected running.
  - **Hot-Reload User Packs (`Ctrl+Shift+R`)** and **Export Sanitized Debug Bundle** (strips `C:\Users\<name>` cleanly before copying to clipboard).
- **Companion Mini-Mode (`Ctrl+Shift+M`):** Resizes the window to a compact **`360×210` always-on-top** floating HUD strip (`window:setMiniMode`) with direct access to quick status controls (dedicated `#/mini` component view also exists in `CompanionMiniWindow.tsx`).

### Complete Keyboard Shortcut Reference

| Shortcut | Action | Scope |
|---|---|---|
| `Ctrl + K` | Open Command Palette (`>`, `@`, `/` prefixes) | Global inside app |
| `Ctrl + Enter` | Apply / Force Sync Presence Now | Stage & Global |
| `Ctrl + 1` / `2` / `3` | Switch Stage / Flow Timeline / Vision ROI Studio | Workspace |
| `F1` | Start Interactive Guided Onboarding Tour | Global inside app |
| `Ctrl + B` | Toggle Left Game Library Sidebar | Studio Shell |
| `Ctrl + I` | Toggle Right Live Discord Preview | Studio Shell |
| `Ctrl + G` | Switch Sidebar Compact List vs Cover-Art Grid | Library |
| `Ctrl + Shift + I` | Toggle V4 Live Signal Inspector Drawer | App |
| `Ctrl + Shift + L` | Toggle Manual Lock (freeze Stage copy) | Arbitrator |
| `Ctrl + Shift + Y` | Toggle Yield to Native Discord RPC | Arbitrator |
| `Ctrl + Shift + M` | Pop Out / Restore Companion Mini-Mode (`360×210`) | Window |
| `Ctrl + Shift + T` | Cycle Studio Theme (`Obsidian` / `Pure OLED` / `Discord Slate`) | Appearance |
| `Ctrl + Shift + R` | Hot-Reload User Packs from `%APPDATA%` | Packs |
| `Ctrl + Shift + Backspace` | Clear Active Presence | Presence |
| Configured Global Hotkeys | Global Toggle On/Off & Global AFK Toggle (system-wide, registered via `HotkeyManager`) | Windows OS |
