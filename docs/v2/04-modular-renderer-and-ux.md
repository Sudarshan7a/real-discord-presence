# Phase V2-4: Modular Renderer Architecture, V2 Controls, & Dual Live Preview

## 1. Goal & Non-Goals

### Goal
Replace the single ~35 KB `electron/renderer/app.ts` file with clean, modular TypeScript components bundled by `esbuild`, while exposing all V2 Discord Rich Presence capabilities in a calm, clutter-free launcher interface:
1. Modularize renderer into `state/` and `components/` (every file `< 250 LOC`).
2. Add **3 restrained matte-dark themes** via `data-theme` CSS variables: `obsidian` (default), `oled` (pure black), and `slate` (Discord-native dark).
3. Expose all V2 Rich Presence controls cleanly using progressive disclosure (keep basic controls front-and-center; tuck advanced links/buttons/automation into clean collapsible cards):
   - Activity Type selector (`Playing`, `Listening`, `Watching`, `Competing`)
   - Status Display Mode (`App Name`, `State`, `Details`)
   - Small Badge picker (built-in badges + Developer Portal Asset Inspector dropdown + custom HTTPS URL)
   - Clickable URLs (`details_url`, `state_url`, `large_url`, `small_url`)
   - 2 Clickable Profile Buttons editor (with inline reminder that Discord hides self-buttons on your own preview)
   - Countdown & Progress Bar timer inputs
   - Game Tags & Region filter chips in the sidebar
4. Build a **Dual Live Preview** in the right rail:
   - **Full Discord Profile Card** (including Small Badge overlay circle, animated GIF/WebP support, clickable link indicators, and 2 button pills)
   - **Compact Member-List Row** showing exact live output of `status_display_type` (e.g., *"Playing Wuthering Waves"* vs *"Playing Exploring Solaris-3"*)
5. Add a **`Ctrl+K` Command Palette** for instant keyboard switching across My Games, Quick-AFK, and Catalog Search.

### Non-Goals
- Do **not** add React or heavy UI frameworks—keep zero-overhead TypeScript DOM modules bundled via `esbuild`.
- Tray icons, global OS hotkeys, and Debug Bundle live in Phases V2-5 and V2-6.

---

## 2. Exact File Delta

### CREATE
- `electron/renderer/state/store.ts` — Central reactive state (`games`, `selectedGameId`, `session`, `settings`, `filters`, pub/sub notify)
- `electron/renderer/components/sidebar.ts` — Game list, tag/region filters, search, pin/active indicators
- `electron/renderer/components/editor.ts` — Hero header, Turn On/Off/AFK buttons, presets, basic & collapsible advanced RPC fields
- `electron/renderer/components/preview-card.ts` — Dual Discord preview (Full Profile Card + Compact Member-List Row + live image validation)
- `electron/renderer/components/add-game-modal.ts` — Multi-region Catalog Search + Custom App ID + Developer Portal Asset Inspector picker
- `electron/renderer/components/edit-game-modal.ts` — Edit game metadata, App ID, tags, region, default artwork & buttons
- `electron/renderer/components/command-palette.ts` — `Ctrl+K` keyboard launcher modal
- `electron/renderer/components/settings-panel.ts` — Theme switcher, Quiet Hours, Idle AFK, Template Vars, and opt-in Conflict Pause controls

### MODIFY
- `electron/renderer/app.ts` — Slim ~80-line bootstrap wiring `store.ts`, component mounts, and `window.presenceApi` event listeners
- `electron/renderer/index.html` — Clean semantic layout slots + modal containers matching new components
- `electron/renderer/styles.css` — 3 theme palettes (`[data-theme="obsidian" | "oled" | "slate"]`), dual preview styling, small-badge circular cutout, command palette styling

---

## 3. UI & Design Guardrails

> **Visual Guardrail:** Keep a flat matte-dark layout with clean 1px borders and no decorative gradients or extra card clutter.

1. **Restrained Visual Aesthetic:**
   - Matte dark surfaces, crisp 1px borders, clean typography, zero loud neon gradients or cluttered dashboard widgets.
   - Maintain clear 3-column desktop ergonomics: `270px` Launcher Sidebar | Fluid Workspace | `320px` Live Preview & Rail.
2. **Progressive Disclosure (No Form Overload):**
   - **Always visible in Workspace:** Game Header + Primary **Turn On / Turn Off** CTA + Quick-AFK button, Activity Presets bar, `Details`, `State`, and `Session Timer`.
   - **Collapsible `<details>` Card 1 ("Rich Card Extras"):** Activity Type, Status Display Mode, Small Badge + Tooltip, Party Size, Clickable URLs, and 2 Profile Buttons.
   - **Collapsible `<details>` Card 2 ("Automation & Privacy"):** Weighted Scenario Auto-Cycle, Quiet Hours, Idle/AFK policy, Template Variables (`{region}`, `{rank}`).
3. **XSS & Security Safety:**
   - Never inject user-entered game names, details, state, or URLs via `innerHTML`. Always use `textContent` and `document.createElement`.
   - Maintain strict CSP in `index.html`: `default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; script-src 'self';`.
4. **Actionable Feedback:**
   - When `status === 'paused'`, display a calm amber banner explaining why (`Quiet Hours active until 08:00`, `Paused — AFK`, or `Paused while real game is running`) with a 1-click **Resume Now** button.
   - When `buttons` are configured, display a subtle caption: *"Note: Discord hides clickable buttons on your own profile preview — friends and alt accounts will see them."*

---

## 4. Implementation Specification & Edge Cases

### 4.1 Central State Store (`electron/renderer/state/store.ts`)
- Hold single immutable-style snapshot updated from `window.presenceApi`.
- Provide `subscribe(listener)` and granular render triggers so typing in `inputDetails` only re-renders `preview-card.ts`, not the entire sidebar or modal.

### 4.2 Dual Live Preview Logic (`electron/renderer/components/preview-card.ts`)
- **Profile Card:**
  - Header changes dynamically with `activityType`: `0 -> PLAYING A GAME`, `2 -> LISTENING TO`, `3 -> WATCHING`, `5 -> COMPETING IN`.
  - Small badge renders as a `22x22` circular icon overlapping the bottom-right corner of the `64x64` large artwork with a dark cutout ring.
  - Progress bar renders beneath timestamps when `timerMode === 'progress'`.
  - Renders up to 2 full-width Discord-style button previews (`#4e5058`).
- **Compact Member-List Row:**
  - Prefix by `activityType`: `Playing`, `Listening to`, `Watching`, `Competing in`.
  - Suffix by `statusDisplayType`:
    - `0` -> `game.name`
    - `1` -> `state || game.name`
    - `2` -> `details || game.name`

### 4.3 `Ctrl+K` Command Palette (`electron/renderer/components/command-palette.ts`)
- Global `keydown` listener for `(e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'`.
- Arrow Up/Down navigation, Enter to select/launch, Escape to close.
- Supports instant actions:
  - Launch any saved game directly
  - `Turn Off Presence`
  - `Toggle AFK Mode`
  - `Add New Game...` (opens Add Modal)

---

## 5. Verification Gate

```powershell
pnpm typecheck
pnpm build
pnpm test
pnpm start
```

### Pass Criteria
1. `esbuild` bundles `dist/electron/renderer/app.js` cleanly with zero warnings.
2. Every modular renderer file stays readable and focused (`< 300 LOC`).
3. Manual UI walkthrough confirms:
   - Switching themes (`Obsidian`, `OLED`, `Slate`) updates immediately and persists across restart.
   - Pressing `Ctrl+K` opens the palette, filters games, and switches active presence cleanly.
   - Editing Activity Type, Status Display Mode, Small Badge, and 2 Buttons updates both the Profile Card and Compact Member-List previews live without console errors.
   - Developer Portal Asset Inspector lists uploaded keys when given a valid custom App ID.
