Save this as **`docs/ui/03-studio-shell-store-and-actions.md`** and feed it to your coding agent after Phase UI-02 passes its exit gates.

---

````markdown
<!-- 03-studio-shell-store-and-actions.md -->
# Phase UI-03 Specification: 3-Pane Studio Shell, Zustand IPC Store & Unified Action Registry

**Target Deliverable:** Build the frameless native Windows desktop shell (custom titlebar + 3-pane `react-resizable-panels` v4 workspace + docked Live HUD slot), wire the selector-isolated `zustand` v5 bridge to `window.presenceApi`, and implement the **Unified Semantic Action Registry** shared across toolbars, hotkeys, context menus, and `Ctrl+K`.

**Handoff Rule for Coding Agent:**

- Install `react-resizable-panels` v4 (`>= 4.27`)—do **NOT** use legacy v2 API names (`PanelGroup`, `PanelResizeHandle`, `direction`).
- Never subscribe to the entire Zustand store inside layout containers or list components; always select atomic primitives or wrap multi-key selectors in `useShallow`.
- Keep every authored TypeScript module under **300 LOC** and maintain zero CSP violations, zero `any` leaks, and zero `dangerouslySetInnerHTML`.

---

## 1. Phase Dependencies

```bash
pnpm add react-resizable-panels
```
````

_(Zustand v5, Lucide icons, and `coss ui` primitives were installed in Phases UI-01 and UI-02.)_

---

## 2. Target Repository Layout (Phase UI-03 Scope)

```text
src/renderer/
├── store/
│   ├── usePresenceStore.ts       # Main-process IPC mirror (arbitrator state, live RPC, timers, offers)
│   ├── useShellStore.ts          # Renderer-only workspace UI state (active view, library mode, inspector tab)
│   └── presenceBridge.ts         # Single StrictMode-safe window.presenceApi subscriber & toast router
├── actions/
│   ├── types.ts                  # Typed ActionId union, ActionDefinition, ActionContext
│   ├── actionRegistry.ts         # Single source of truth for all desktop commands & keybindings
│   └── useGlobalHotkeys.ts       # Keyboard dispatcher respecting inputs, modals & Ctrl+K chords
└── components/
    └── shell/
        ├── Titlebar.tsx          # Frameless 36px Windows titlebar + global Ctrl+K trigger + window controls
        ├── StudioShell.tsx       # 3-pane react-resizable-panels v4 layout + persisted snap/collapse state
        ├── PaneSeparator.tsx     # 1px hairline separator with expanded hit target & data-separator styling
        └── StatusBarSlot.tsx     # 42px bottom docked container (stubbed now, populated in Phase UI-06)

```

---

## 3. Frameless Windows Titlebar (`Titlebar.tsx`)

Adopt the Linear / Raycast matte desktop chrome pattern: unobtrusive, 36px tall (`--layout-titlebar-h`, drops to `28px` in `mini` density), visually receded (`bg-sidebar`), and bounded below by a 1px hairline (`border-b border-border`).

### A. Layout Zones (Left → Center → Right)

1. **Left Zone (`-webkit-app-region: no-drag` on interactive children):**

- Subtle studio mark + wordmark (`Presence Studio`, muted on unfocused windows via `--chrome-title-opacity`).
- Quick panel toggle icon buttons (`coss Button` `variant="ghost" size="icon-sm"` with `coss Tooltip` showing shortcut):
- Toggle Library Sidebar (`Ctrl+B`)
- Toggle Live Preview Inspector (`Ctrl+I`)

2. **Center Zone (Command Trigger Pill):**

- Centered compact search trigger button (`max-w-[340px] w-full h-7`), styled as an inset control (`bg-background/60 border border-border hover:border-strong`), showing a `Search` icon, `"Search 19,000+ games, activities, or actions..."`, and a right-aligned `<Kbd>Ctrl K</Kbd>`.
- Clicking dispatches the `ui.openCommandPalette` action from the Action Registry.

3. **Right Zone (Telemetry Dot + Companion Popout + Native Window Controls):**

- Compact **Discord IPC Status Pill** (pulsing Emerald dot when connected to `\\.\pipe\discord-ipc-*`, Amber when reconnecting/coalescing, muted when disconnected; clicking opens Connection Diagnostics / Setup Wizard).
- **Pop Out Mini-Mode** icon button (`PictureInPicture2`, `Ctrl+Shift+M`) invoking `window.presenceApi.window.openMiniMode()`.
- **Windows Caption Controls** (`Minimize`, `Maximize / Restore`, `Close`), 44px wide × full 36px height each, strictly `-webkit-app-region: no-drag`, using crisp 14px Lucide icons (`Minus`, `Square`/`Copy`, `X`). The Close button transitions to `hover:bg-destructive hover:text-white` (Windows 11 native convention).

### B. Electron Drag & Double-Click Behavior

- Apply `[-webkit-app-region:drag]` on the outer `<header>` bar and `[-webkit-app-region:no-drag]` on every button, input, and menu trigger inside it.
- Ensure Electron's Main process uses `frame: false` (or `titleBarStyle: 'hidden'` on Windows) and exposes `window.presenceApi.window.{minimize, toggleMaximize, close, isMaximized, onMaximizedChanged, onFocusChanged}` so the Maximize icon swaps reliably on Windows Snap Layouts (`Win+Arrow`).

---

## 4. 3-Pane Resizable Studio Shell (`StudioShell.tsx`)

### A. `react-resizable-panels` v4.27+ API Contract (CRITICAL — Do Not Use v2 Syntax)

- **Imports:** `import { Group, Panel, Separator, useDefaultLayout, usePanelRef } from "react-resizable-panels";`
- **Orientation prop:** Use `orientation="horizontal"` (NOT `direction`).
- **Unit rules:** Bare numbers are **pixels** (`defaultSize={248}`, `minSize={204}`, `maxSize={340}`); strings without units or ending in `%` are percentages (`"50%"`).
- **Window resize preservation:** Set `groupResizeBehavior="preserve-pixel-size"` on the Left Sidebar and Right Inspector panels so resizing the Electron window keeps sidebars crisp in pixels while the Center Stage (`groupResizeBehavior="preserve-relative-size"`) absorbs all extra space. _(Rule: at least one `Panel` in every `Group` MUST use `preserve-relative-size`.)_
- **Persistence:** Wire `const { defaultLayout, onLayoutChanged } = useDefaultLayout({ id: "presence-studio-shell-v3", storage: localStorage });` onto `<Group>`. `onLayoutChanged` fires only on pointer release and persists `meta.requestedLayout`, preventing narrow window resizes from permanently squashing saved widths.

### B. Exact 3-Pane Geometry & Attention Hierarchy

| Pane                                | `id`          | Surface Role                        | Default / Min / Max         | Collapsible?                       | Resize Behavior          |
| ----------------------------------- | ------------- | ----------------------------------- | --------------------------- | ---------------------------------- | ------------------------ |
| **1. Left Library Sidebar**         | `"sidebar"`   | `bg-sidebar` (Receded Surface 1)    | `248px` / `204px` / `360px` | `collapsible`, `collapsedSize={0}` | `preserve-pixel-size`    |
| **2. Center Activity Stage**        | `"stage"`     | `bg-background` (Primary Surface 0) | Auto flex / `440px` min     | Never                              | `preserve-relative-size` |
| **3. Right Live Preview Inspector** | `"inspector"` | `bg-sidebar` (Receded Surface 1)    | `332px` / `296px` / `420px` | `collapsible`, `collapsedSize={0}` | `preserve-pixel-size`    |

### C. Imperative Collapse & Smooth Programmatic Transitions

- Attach `sidebarRef = usePanelRef()` and `inspectorRef = usePanelRef()`.
- Expose imperative toggle bridges so the Action Registry (`Ctrl+B`, `Ctrl+I`) calls `.collapse()` / `.expand()` and updates `useShellStore` booleans (`isSidebarCollapsed`, `isInspectorCollapsed`) via each `Panel`'s `onResize` callback.
- Add a guarded CSS transition so programmatic button/hotkey toggles glide smoothly while manual pointer drags stay 1:1 glued to the cursor with zero lag:

```css
[data-group]:not([data-resizing]) > [data-panel] {
  transition: flex-grow 180ms cubic-bezier(0.2, 0, 0, 1);
}
@media (prefers-reduced-motion: reduce) {
  [data-group] > [data-panel] {
    transition: none;
  }
}
```

### D. Tactile 1px Hairline Separator (`PaneSeparator.tsx`)

- Render `<Separator>` as a **direct DOM child** of `<Group>` (mandatory v4 rule).
- Set `resizeTargetMinimumSize={{ fine: 8, coarse: 16 }}` on `<Group>` so users get a comfortable 8px mouse grab zone while visually rendering a crisp **1px hairline** (`w-px bg-border`).
- Style interaction states using v4's `data-separator` attribute (`inactive` → hairline `bg-border`; `hover` → subtle `bg-border-strong`; `active` / `focus` → `bg-primary` with clean focus ring).
- Keep default double-click enabled (`disableDoubleClick={false}`) so double-clicking any pane divider snaps the adjacent panel back to its ergonomic default width.

### E. Vertical Frame Composition

Wrap the outer desktop viewport as a non-scrolling flex column:

1. `<Titlebar />` — fixed `36px` top chrome.
2. `<Group orientation="horizontal" ...>` — `flex-1 min-h-0` containing the 3 panes (each pane owns its own internal `ScrollArea` or Virtualizer—the outer shell NEVER scrolls).
3. `<StatusBarSlot />` — fixed `42px` bottom docked container (`border-t border-border bg-sidebar`), hosting the Live Detection Control Bar in Phase UI-06.

---

## 5. Zustand v5 IPC Store & StrictMode-Safe Bridge

### A. Store Splitting Rule (Prevent Render Cascades)

Never merge high-frequency telemetry with static UI layout state in a single un-sliced subscription:

1. **`usePresenceStore.ts` (Mirror of Main-Process Truth):**

- `ipcStatus`: `{ connected: boolean; pipeIndex: number | null; coalescingUntilMs: number | null; lastError: string | null }`
- `arbitrator`: `{ winningLayer: ArbitratorLayer; manualLock: boolean; yieldToNative: boolean; graceTtlEndsAtMs: number | null; adminElevationMismatch: boolean }`
- `activePresence`: `{ gameId: string | null; gameTitle: string | null; packTier: 'user' | 'bundled' | 'archetype' | null; cluster: 'A' | 'B' | 'C' | 'D' | 'manual' | null; confidence: number; details: string; state: string; statusDisplayType: 0 | 1 | 2; detailsUrl?: string; stateUrl?: string; largeImageUrl?: string; smallImageUrl?: string; partySize?: number; partyMax?: number; soloLocked: boolean; sessionStartedAtMs: number | null; activityStartedAtMs: number | null }`
- `pendingOffer`: `{ id: string; gameId: string; gameTitle: string; activityLabel: string; cluster: 'A' | 'B' | 'C' | 'D'; detectedAtMs: number } | null`
- `activeFlow`: `{ flowId: string | null; stepIndex: number; nextTransitionAtMs: number | null; paused: boolean }`
- Store actions call `window.presenceApi.*` asynchronously and **never** mutate authoritative Main-process truth optimistically without rollback on IPC rejection (except instantaneous toggle affordances that reconcile on the next IPC state broadcast).

2. **`useShellStore.ts` (Renderer Workspace State, persisted to `localStorage`):**

- `activeWorkspace`: `'stage' | 'flows' | 'roi-studio' | 'settings'`
- `libraryViewMode`: `'grid' | 'list'` (Cover-Art Launcher Grid ↔ Compact Sidebar)
- `selectedGameId`: `string | null`
- `isSidebarCollapsed` / `isInspectorCollapsed`: `boolean`
- `isCommandPaletteOpen`: `boolean`
- `activeWizard`: `'valve-gsi' | 'forza-loopback' | 'elevation-parity' | null`

### B. StrictMode-Safe IPC Lifecycle (`presenceBridge.ts`)

- Expose `mountPresenceBridge(): () => void` called inside a single `useEffect` in `Providers.tsx`.
- On mount:

1. Hydrate initial snapshot via `await window.presenceApi.getStateSnapshot()`.
2. Register push listeners (`onStateChanged`, `onDetectionOffer`, `onPacksReloaded`, `onWindowFocusChanged`) and collect their unsubscribe functions.
3. Route incoming `onDetectionOffer` events (fired when `MANUAL_LOCK` blocks an auto-switch) straight into `coss Toast` using a **stable deduplication ID** (`id: "presence-detected-offer"`):

- Title: `Detected: ${offer.gameTitle}`
- Description: `${offer.activityLabel} · Cluster ${offer.cluster}`
- Action button: `"Apply"` → calls `window.presenceApi.arbitrator.acceptOffer(offer.id)`
- Secondary/Dismiss: `"Keep Lock"` → calls `window.presenceApi.arbitrator.dismissOffer(offer.id)`

4. Route `onPacksReloaded` (`%APPDATA%\packs\` fs.watch event) to a lightweight toast (`id: "packs-hot-reload"`) and trigger the Command Palette search index rebuild hook.

- On cleanup: invoke every unsubscribe handle cleanly so React 19 StrictMode dev remounts never duplicate IPC listeners or double-fire toasts.

### C. High-Frequency Timer Isolation Rule

Do **NOT** store a ticking `elapsedSeconds` counter in Zustand. Store immutable timestamps (`sessionStartedAtMs`, `activityStartedAtMs`, `graceTtlEndsAtMs`, `coalescingUntilMs`) in `usePresenceStore` and let only the leaf `<ElapsedTimer />` component tick locally via a `1000ms` interval (`font-mono tabular-nums`).

---

## 6. Unified Semantic Action Registry (`src/renderer/actions/`)

Every user-triggerable operation is declared **once** in `actionRegistry.ts`. Toolbar buttons, right-click `coss Menu` items, Global Hotkeys, and `Ctrl+K` Command Palette v2 all read from this single registry—eliminating shortcut drift, missing disabled states, and duplicate handlers.

### A. Core Interface (`actions/types.ts`)

```ts
export type ActionCategory =
  | "navigation"
  | "presence"
  | "view"
  | "theme"
  | "diagnostics";

export interface StudioAction {
  id: ActionId;
  label: string;
  keywords?: string[]; // Extra search terms for Ctrl+K fuzzysort
  category: ActionCategory;
  icon: LucideIcon;
  shortcut?: string; // Canonical format: "Mod+K", "Mod+Shift+L", "Mod+B"
  when?: (ctx: ActionContext) => boolean; // Disables/hides when inapplicable
  isActive?: (ctx: ActionContext) => boolean; // Toggle highlight state
  execute: (ctx: ActionContext) => void | Promise<void>;
}
```

### B. Required Core Actions (Register All 15 in Phase UI-03)

| Action ID                    | Label                           | Shortcut              | Category      | Behavior                                                  |
| ---------------------------- | ------------------------------- | --------------------- | ------------- | --------------------------------------------------------- |
| `ui.openCommandPalette`      | Open Command Palette            | `Mod+K`               | `navigation`  | Opens `Ctrl+K` search modal                               |
| `ui.toggleSidebar`           | Toggle Library Sidebar          | `Mod+B`               | `view`        | Calls `sidebarRef.collapse()/expand()`                    |
| `ui.toggleInspector`         | Toggle Live Preview             | `Mod+I`               | `view`        | Calls `inspectorRef.collapse()/expand()`                  |
| `ui.toggleLibraryView`       | Switch Grid / Compact List      | `Mod+G`               | `view`        | Flips `libraryViewMode` (`grid` ↔ `list`)                 |
| `ui.openMiniMode`            | Pop Out Companion Mini-Mode     | `Mod+Shift+M`         | `view`        | Calls `window.presenceApi.window.openMiniMode()`          |
| `presence.toggleManualLock`  | Toggle Manual Lock              | `Mod+Shift+L`         | `presence`    | Toggles Arbitrator Layer 1 `MANUAL_LOCK`                  |
| `presence.toggleYieldNative` | Toggle Yield to Native Discord  | `Mod+Shift+Y`         | `presence`    | Toggles Layer 2 `NATIVE_YIELD`                            |
| `presence.clearActive`       | Clear Active Presence           | `Mod+Shift+Backspace` | `presence`    | Clears custom RPC over IPC                                |
| `presence.forcePush`         | Force Sync Presence Now         | `Mod+Enter`           | `presence`    | Triggers immediate update respecting 15s IPC rate limiter |
| `nav.stage`                  | Go to Activity Stage            | `Mod+1`               | `navigation`  | Switches center workspace to `'stage'`                    |
| `nav.flows`                  | Go to Session Flow Timeline     | `Mod+2`               | `navigation`  | Switches center workspace to `'flows'`                    |
| `nav.roiStudio`              | Go to Vision ROI Studio         | `Mod+3`               | `navigation`  | Switches center workspace to `'roi-studio'`               |
| `theme.cycle`                | Cycle Studio Theme              | `Mod+Shift+T`         | `theme`       | Cycles `obsidian` → `oled` → `discord-slate`              |
| `diag.reloadPacks`           | Reload User Packs (`%APPDATA%`) | `Mod+Shift+R`         | `diagnostics` | Invokes pack registry refresh + toast feedback            |
| `diag.exportDebugBundle`     | Export Debug Bundle             | —                     | `diagnostics` | Calls Main debug exporter + anchored confirmation toast   |

### C. Keyboard Dispatcher Rules (`useGlobalHotkeys.ts`)

- Attach a single `keydown` listener on `window`.
- Normalize `Ctrl` (Windows/Linux) and `Meta` (macOS future-proofing) to `Mod`.
- **Input Guard:** When `document.activeElement` is `<input>`, `<textarea>`, `<select>`, or `[contenteditable="true"]`, **ignore** single-key and text-editing chords—ONLY allow `Mod+K` (Command Palette), `Mod+Enter` (Force Sync), and `Escape` to fire.
- **Modal Guard:** When a blocking `AlertDialog` or `Dialog` is open, suppress background workspace shortcuts (`Mod+1..3`, `Mod+B`, `Mod+I`) so keyboard navigation stays trapped cleanly inside the modal.
- Always call `e.preventDefault()` only when a matching enabled action (`when(ctx) !== false`) executes.

---

## 7. Verification & Exit Gates (Must Pass Before Phase UI-04)

- [ ] Custom frameless titlebar drags the Electron window smoothly; clicking Minimize, Maximize/Restore, Close, Mini-Mode Popout, and `Ctrl+K` trigger works without drag interception.
- [ ] Unfocusing the Electron window dims titlebar chrome cleanly (`data-window-focused="false"`) and restores immediately on focus.
- [ ] Dragging both pane dividers resizes smoothly at 60/120fps; double-clicking resets default widths; reloading the app restores exact persisted pane widths via `useDefaultLayout`.
- [ ] Resizing the Electron desktop window preserves pixel widths on the Left Sidebar and Right Live Preview Inspector while the Center Stage expands/shrinks cleanly (`preserve-pixel-size` vs `preserve-relative-size`).
- [ ] Pressing `Ctrl+B` and `Ctrl+I` smoothly collapses/expands the Sidebar and Inspector; keyboard arrow keys resize focused separators with full ARIA values.
- [ ] Firing mock `window.presenceApi` detection offers deduplicates into a single updating `coss Toast` (`id: "presence-detected-offer"`) even under React 19 StrictMode double-mount.
- [ ] Ticking presence timers never re-render the Sidebar or Titlebar (verified via React DevTools Profiler).
- [ ] Every authored file in Phase UI-03 is `< 300 LOC`, and `pnpm run typecheck` + `pnpm run audit:safety` pass 100%.
