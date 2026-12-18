Save this as **`docs/ui/05-stage-composer-preview-and-flow-timeline.md`** and feed it to your coding agent after Phase UI-04 passes its exit gates.

---

````markdown
<!-- 05-stage-composer-preview-and-flow-timeline.md -->
# Phase UI-05 Specification: Activity Stage Composer, Dual Discord Live Preview & Visual Session Flow Timeline

**Target Deliverable:** Build the three flagship studio surfaces that define the product's day-to-day craft:

1. **Activity Stage Composer** (Center Pane — `'stage'` workspace): Category tabs → Activity cards stamped with Social Value Pillar tags (`Flex`, `LFG`, `Discovery`, `Drama`, `Vibe`) → `Motion` layout-animated Modifier Pills + deterministic Solo-Lock guard + custom slot/URL/button overrides.
2. **Dual Discord Live Preview** (Right Inspector Pane): Pixel-faithful **Discord Profile Card** + **Compact Member-List Row** with live `status_display_type` (`0`/`1`/`2`) simulation, animated WebP/AVIF/GIF artwork preview, clickable URL indicators, split `tabular-nums` timers, and isolated **Ash / Dark / Onyx** Discord theme switcher.
3. **Visual Session Flow Timeline** (Center Pane — `'flows'` workspace): Horizontal `@dnd-kit/react` sortable step chain with `±20%` human duration jitter, `autoStep` slot counters, live progress scrubber, and keyboard/ARIA reorder parity.

**Handoff Rule for Coding Agent:**

- Use the modern **`@dnd-kit/react`** package family (NOT legacy `@dnd-kit/core` / `@dnd-kit/sortable`).
- Reuse `coss ui` primitives (`Tabs`, `ToggleGroup`, `Card`, `Badge`, `Slider`, `Switch`, `Input`, `Popover`, `Tooltip`, `Collapsible`) for every control—zero hand-rolled sliders or popovers.
- All presence string composition, `{{slot}}` interpolation, Solo-Lock enforcement, and Discord `2–128` char clamping MUST match or call `ActivityComposer` from `src/shared/` (never diverge in renderer preview math).
- Keep every authored TypeScript module under **300 LOC**, zero `dangerouslySetInnerHTML`, `https://`-only URLs, and 100% passing `pnpm run typecheck` + `pnpm run audit:safety`.

---

## 1. Phase Dependencies

```bash
pnpm add @dnd-kit/react @dnd-kit/helpers @dnd-kit/abstract @dnd-kit/dom
```
````

_(`motion`, `lucide-react`, `zustand`, and `coss ui` primitives are already installed from Phases UI-01 to UI-03.)_

---

## 2. Target Repository Layout (Phase UI-05 Scope)

```text
src/renderer/features/
├── composer/
│   ├── StageComposer.tsx           # Center stage header, category tabs, activity grid, sticky action bar
│   ├── ActivityCard.tsx            # Memoized activity card with Social Value Pillar badge & live selection ring
│   ├── ModifierPillGroup.tsx       # Motion layout-animated ToggleGroup pills + Solo-Lock visual guard
│   ├── SlotAndPartyControls.tsx    # Custom {{slot}} inputs, Party [size/max] stepper, Solo-Lock dimmer
│   └── AdvancedPresenceDrawer.tsx  # Collapsible status_display_type (0/1/2), https:// URLs, Buttons (max 2)
├── preview/
│   ├── DiscordLivePreview.tsx      # Inspector wrapper: Ash/Dark/Onyx SegmentedControl + Dual preview stack
│   ├── DiscordMemberRow.tsx        # Compact server member-list row accurately simulating status_display_type
│   ├── DiscordProfileCard.tsx      # Full Discord Rich Presence card (large/small animated art, URLs, buttons)
│   └── ElapsedTimer.tsx            # Isolated 1000ms leaf timer (font-mono tabular-nums, count-up & count-down)
└── flow/
    ├── FlowTimeline.tsx            # @dnd-kit/react DragDropProvider horizontal sortable chain + DragOverlay
    ├── FlowStepNode.tsx            # Sortable step card (handle, duration ±20% jitter, autoStep badge, progress)
    ├── FlowConnector.tsx           # Directional arrow + jitter window readout between steps
    └── FlowStepEditorPopover.tsx   # coss Popover to edit step activity, base minutes, ±20% jitter & autoStep

```

---

## 3. Activity Stage Composer (`src/renderer/features/composer/`)

### A. Visual Hierarchy & Layout Flow (Top → Bottom)

1. **Game Stage Header (`px-5 pt-4 pb-3 border-b border-border`):**

- Left: `40×40px` game cover thumbnail, game title (`text-base font-semibold tracking-tight`), and compact metadata strip:
- **Pack Tier Badge:** `User Override` (`%APPDATA%`), `Curated Pack`, or `Archetype` (with hover tooltip explaining priority resolution).
- **Live Detection Capability Badge:** Shows Cluster dot (`--cluster-a..d`) if the title is among the 28 live-detectable games (e.g., `Cluster A · Local API`), or `Manual / Flow` otherwise.

- Right: Quick actions (`Pin Game`, `Open Pack JSON` if user override exists, and workspace segmented switch `Stage | Flow Timeline`).

2. **Category Tabs (`coss Tabs` with `variant="underline"`):**

- Renders the pack's activity categories (e.g., for Genshin Impact v7.2: `Endgame`, `Exploration`, `Co-op & Domains`, `Story & Quests`, `Chill / AFK`).
- Uses `Animate UI`'s shared sliding `TabsIndicator` (`SPRING_SNAPPY`) so switching categories feels crisp and physical.

3. **Activity Card Grid (`grid grid-cols-1 xl:grid-cols-2 gap-2.5`):**

- Each `ActivityCard` shows:
- Activity title (`text-[13px] font-medium`) and 1-line composed preview snippet (`text-xs text-muted-foreground truncate`).
- **Social Value Pillar Badge** (top-right): Strictly mapped to our restrained OKLCH pillar tokens (`Flex`, `LFG`, `Discovery`, `Drama`, `Vibe`)—12% tinted background, 28% tinted 1px border, zero neon glow.
- Active indicator: `border-primary/70 bg-primary/10` + subtle check mark when selected.

4. **Modifier Pill Rack & Solo-Lock Guard (`ModifierPillGroup.tsx` + `SlotAndPartyControls.tsx`):**

- Renders the selected activity's modifier groups (Difficulty, Boss/Map, Rank/Tier, Role, Mode) as tactile rounded pills (`coss ToggleGroup` wrapped in `<LayoutGroup>` from `motion/react`).
- **Tactile Feedback:** Active pill transitions via `SPRING_MICRO` with `active:scale-[0.98]`; when a pill's option changes available downstream modifiers, `motion.div layout` smoothly shifts sibling pills without harsh jumps.
- **Mandatory Solo-Lock Enforcement UX:**
- Whenever a selected option matches the pack's `soloRequiredOptions` (e.g., Genshin Impact `Stygian Onslaught` → `Fearless` or `Dire`), immediately:

1. Lock `partySize` / `partyMax` to solo (`undefined` or `[1, 1]` per `ActivityComposer` contract).
2. Visually dim the Party Size stepper (`opacity-45 pointer-events-none`) and render an animated inline crimson/amber **`Solo-Locked`** pill (`Lock` icon + `Tooltip`: _"Required solo by Fearless/Dire ruleset — party size disabled"_).
3. Fire an `anchoredToastManager` micro-hint on the party control if the user previously had a party size > 1 set, explaining why it automatically cleared.

4. **Custom Slots, Links & Advanced RPC Controls (`AdvancedPresenceDrawer.tsx`):**

- `coss Collapsible` section (closed by default to keep visual noise low, shows a compact badge like `2 URLs · Status: Details` when customized):
- **`status_display_type` Selector (`coss SegmentedControl`):** `0: Game Name` | `1: State` | `2: Details` — immediately updates `DiscordMemberRow` live so users see the exact text shown in Discord's member list.
- **Clickable URLs (`details_url`, `state_url`, `large_url`, `small_url`):** `coss InputGroup` with fixed `https://` visual prefix, real-time `256`-char counter (`font-mono tabular-nums`), and strict `https://` Zod validation error state (rejects `javascript:`, `http://`, `file://`, and raw IPv4 addresses per Section 3 Privacy & Security invariants).
- **Custom Buttons (Max 2):** Label (`1–32` chars) + validated `https://` URL, with clear helper note: _"Visible to other Discord users on your profile."_
- **Timer Mode:** `Split Timers` (`sessionStartedAtMs` vs `activityStartedAtMs`), `Reset Activity Timer on Apply`, or `Countdown (End Timestamp)` for timed raids/flows.

6. **Sticky Bottom Apply Strip (`border-t border-border bg-sidebar/95 backdrop-blur-sm`):**

- Left: Character bounds validation badges for composed `details` and `state` (`e.g. 42/128`, turning `--warning` at `>= 115`, clamped cleanly at `128` via `ActivityComposer`).
- Right:
- `Add to Flow` (`coss Button` `variant="secondary"`) — appends current composed activity + modifiers directly onto the active Session Flow Timeline.
- `Apply Presence` (`coss Button` `variant="default"`, shortcut `<Kbd>Ctrl ↵</Kbd>`) — pushes immediately through `window.presenceApi.presence.apply(...)`. When the 15s Discord IPC trailing coalescer is active, show a live tabular-nums countdown (`Queued · 11.4s`) instead of throwing an error or appearing unresponsive.

---

## 4. Dual Discord Live Preview (`src/renderer/features/preview/`)

Docked permanently inside the Right Inspector Pane (`332px` default width). Always reflects the **staged draft** when editing in the Stage Composer, with a clean toggle chip (`Staged Draft` ↔ `Live on Discord`) whenever staged edits differ from what is currently broadcast over `\\.\pipe\discord-ipc-*`.

### A. Preview Header & Isolated Discord Theme Scope

- Header contains a compact `coss SegmentedControl` switching `data-discord-theme` between **`Ash`**, **`Dark`**, and **`Onyx`** (using the isolated CSS variables defined in Phase UI-02 `themes.css`).
- Everything inside the preview canvas reads strictly from `--preview-*` tokens and uses Discord's sans stack (`"gg sans", "Inter Variable", system-ui, sans-serif`) so users verify exact contrast and truncation against Discord Desktop regardless of whether the studio is in Pure OLED or Obsidian.

### B. Preview 1 — Compact Member-List Row (`DiscordMemberRow.tsx`)

Simulates exactly how friends see the user in a Discord server's right-hand member sidebar (`h-11 px-2.5 rounded-md bg-[var(--preview-surface)]`):

- `32×32px` circular user avatar with bottom-right status dot (`--discord-online` / `--discord-idle` / `--discord-dnd`).
- Line 1: Display Name (bold `14px`).
- Line 2 (`12px text-[var(--preview-text-muted)] truncate`): Dynamically renders according to **`status_display_type`** and **`activity_type`**:
- Prefix verb: `Playing` (`0`), `Listening to` (`2`), `Watching` (`3`), `Competing in` (`5`).
- Highlighted target text:
- `status_display_type === 0` (**NAME**): renders `{gameName}`
- `status_display_type === 1` (**STATE**): renders `{state}` (falls back to `{gameName}` if empty)
- `status_display_type === 2` (**DETAILS**): renders `{details}` (falls back to `{gameName}` if empty)

- Trailing rich-presence mini document/gamepad glyph when `details` or `party` is present.

### C. Preview 2 — Full Discord Profile Activity Card (`DiscordProfileCard.tsx`)

Simulates Discord's modern dark profile popout activity card (`rounded-lg p-3 bg-[var(--preview-card)] border border-[var(--preview-border)]`):

- **Header Row:** Micro-label (`PLAYING` / `COMPETING IN` in `11px font-semibold uppercase tracking-wide`) + optional trailing ellipsis indicator.
- **Body Row (`flex gap-3 items-start`):**
- **Artwork Slot (`60×60px rounded-lg relative shrink-0`):**
- Supports static PNG/JPG and **animated WebP / AVIF / GIF** external HTTPS URLs natively via `<img>` (strictly `https://` validated, zero inline SVG scripts, `referrerPolicy="no-referrer"`).
- Hovering displays `large_text` inside a `coss Tooltip`; if `large_url` is set, shows pointer cursor + subtle external-link hover cue.
- **Small Image Badge (`20×20px` circular overlap at bottom-right with `2px` cutout ring matching `--preview-card`):** Displays `small_image` + `small_text` tooltip (and clickable cue if `small_url` is set).

- **Text Stack (`min-w-0 flex-1`):**
- Line 1 (App Name): `text-[13px] font-semibold text-[var(--preview-text-primary)] truncate`.
- Line 2 (`details`): `text-xs truncate`. If `details_url` is valid `https://`, render hover underline + external-link affordance (clicking opens sanitized confirmation/external link via Main IPC—never `window.open`).
- Line 3 (`state` + Party): `text-xs truncate`. Appends `({partySize} of {partyMax})` when party size is active and not Solo-Locked. Supports `state_url` hover underline.
- Line 4 (Live Timer via `<ElapsedTimer />`): `text-xs font-mono tabular-nums` with crisp `Clock` / `Gamepad2` icon showing `01:24:08 elapsed` (or `04:12 left` when an end timestamp is active).

- **Split Timers Inspector Pill (Below Card):**
- Displays studio-only diagnostic readouts in `font-mono tabular-nums`:
- `Session Timer`: `sessionStartedAtMs` (persists across activity switches inside the same game)
- `Activity Timer`: `activityStartedAtMs` (resets on activity change)
- `IPC Coalescer`: Ready / Next flush in `Xs`

- **Buttons Stack (Max 2):** Full-width `h-8 rounded-md bg-[var(--preview-button-bg)] hover:bg-[var(--preview-button-hover)] text-xs font-medium` matching Discord desktop buttons, annotated with a subtle muted caption: `"Buttons are visible to other users on Discord."`

---

## 5. Visual Session Flow Timeline (`src/renderer/features/flow/`)

Allows users to chain sequential presence steps (e.g., _Lobby / Preparing_ → _Abyss Floor 12_ → _Boss Clear / Celebration_ → _Cooldown / Teapot_) that automatically advance with human-like timing variance (`±20%` jitter) and dynamic `autoStep` counters (`Attempt 1`, `Attempt 2`, `Floor 9 → 12`).

### A. `@dnd-kit/react` Horizontal Sortable Architecture (CRITICAL Modern API)

Use the current **`@dnd-kit/react`** API (NOT legacy `@dnd-kit/core`):

- **Provider:** Wrap the timeline track in `<DragDropProvider onDragStart={...} onDragOver={...} onDragEnd={...}>` from `@dnd-kit/react`.
- **Sortable Items:** Inside `FlowStepNode.tsx`, use `useSortable` from `@dnd-kit/react/sortable`:
- Pass stable `id: step.id` (never array index), `index`, `handle: handleRef` (dedicated grip handle so clicking pills/buttons inside a step never triggers accidental drags), and axis/container modifiers:
- `RestrictToHorizontalAxis` from `@dnd-kit/abstract/modifiers`
- `RestrictToElement.configure({ element: () => trackRef.current })` from `@dnd-kit/dom/modifiers` _(CRITICAL: always pass the function form `() => trackRef.current`, NEVER `trackRef.current` directly, or the initial `null` ref silently disables containment)_.

- **State Reordering:** On `onDragEnd(event)`:
- If `event.canceled` is `true` (e.g., `Escape` pressed mid-drag), exit early and leave steps untouched.
- Otherwise compute the new ordered array with `move(steps, event)` from `@dnd-kit/helpers` and persist via `window.presenceApi.flows.save(flow)`.

- **Compact `DragOverlay`:** Render `<DragOverlay>` from `@dnd-kit/react` showing a slightly elevated (`shadow-modal scale-[1.02]`), clean step preview card so scrolling horizontally never clips the dragged step, while the original slot renders a dashed 1px drop placeholder (`border-dashed border-primary/50 bg-primary/5`).
- **Keyboard & Screen-Reader Parity:** `@dnd-kit/react` includes built-in pointer, touch, and keyboard sensors (`Space`/`Enter` to pick up, `ArrowLeft`/`ArrowRight` to reorder, `Space`/`Enter` to drop, `Escape` to cancel). Also include accessible icon buttons (`MoveLeft` / `MoveRight`) inside the step's overflow `coss Menu` for effortless one-click reordering.

### B. Flow Step Node Anatomy (`FlowStepNode.tsx`)

Horizontal fixed-width card (`w-[228px] shrink-0 rounded-lg border border-border bg-card p-3`) connected by `<FlowConnector />` chevrons inside a smooth horizontal `coss ScrollArea`:

1. **Top Row:** Dedicated drag handle (`GripVertical` icon, `cursor-grab active:cursor-grabbing`), step number (`01`, `02` in `font-mono tabular-nums`), Social Value Pillar dot, and `...` `coss Menu` (Edit, Duplicate, Move Left/Right, Delete).
2. **Body:** Activity title (`font-medium text-[13px] truncate`), composed `details` / `state` preview, and compact modifier chips.
3. **Timing & `autoStep` Footer:**

- Base duration + live jitter window badge in `font-mono tabular-nums` (e.g., `25m ±20%` → tooltip `"Actual transition randomized between 20m – 30m"`).
- If `autoStep` slot counter is configured (e.g., `{{floor}}` `9 → 12` or `{{attempt}}` `+1`), render a crisp cyan/info pill (`autoStep: +1 / run`).

4. **Live Active Execution State:**

- When this flow is running (`usePresenceStore.activeFlow.flowId === flow.id`), the active step gets a crisp `border-primary` outline, an animated bottom progress bar (`scaleX` GPU transform driven by `nextTransitionAtMs`), and a live countdown (`Next step in 04:18`).

5. **Flow Transport Bar (Top of Timeline View):**

- `Start Flow` / `Pause` / `Skip to Next Step` / `Stop` controls (`coss Toolbar` + `Group`), `Loop Flow` toggle, `Human Jitter (±20%)` master toggle, and `+ Add Step` button opening `FlowStepEditorPopover`.

---

## 6. Privacy, Safety & Performance Guardrails

1. **Zero Raw IPv4 / Private Data Leaks:** Display an immediate inline validation warning if a user manually types a raw IPv4 address (`\b\d{1,3}(?:\.\d{1,3}){3}\b`) into custom `details`, `state`, or slot inputs, matching Section 3 Privacy by Default.
2. **Strict Timer Isolation:** `<ElapsedTimer />` subscribes ONLY to `sessionStartedAtMs` / `activityStartedAtMs` / `endTimestampMs` and manages its own local `setInterval(1000)`—the Activity Card grid, Modifier Pills, and Flow Timeline MUST NOT re-render every second.
3. **Memoized Sortable Nodes:** Wrap `ActivityCard` and `FlowStepNode` in `React.memo` and pause non-essential animations while `isDragging === true` so horizontal dragging stays locked at 60/120fps.
4. **Zero `innerHTML`:** All preview text, tooltips, and slot interpolations render strictly as React text nodes.

---

## 7. Verification & Exit Gates (Must Pass Before Phase UI-06)

- [ ] Selecting a game from the library populates its category tabs, activity cards with Social Value Pillar tags (`Flex` / `LFG` / `Discovery` / `Drama` / `Vibe`), and animated Modifier Pills.
- [ ] Selecting any `soloRequiredOptions` modifier (e.g., Genshin `Stygian Onslaught` → `Fearless` or `Dire`) locks party size immediately, dims party controls, displays the `Solo-Locked` indicator, and strips party count from `DiscordProfileCard`.
- [ ] Switching `status_display_type` between `0 (Name)`, `1 (State)`, and `2 (Details)` updates `DiscordMemberRow` accurately in real time.
- [ ] Toggling `Ash` / `Dark` / `Onyx` inside the Live Preview updates ONLY the preview container without affecting the surrounding studio theme.
- [ ] Animated WebP/AVIF/GIF external `https://` artwork renders smoothly in `DiscordProfileCard`; non-`https://` URLs (`http://`, `javascript:`) are blocked with clear validation feedback.
- [ ] Dragging steps horizontally in `FlowTimeline` constrains movement strictly to the horizontal axis within the track (`RestrictToHorizontalAxis` + `RestrictToElement`), shows a clean `DragOverlay`, cancels cleanly on `Escape`, and works via keyboard (`Space` + `ArrowLeft`/`ArrowRight` + `Enter`).
- [ ] `ElapsedTimer` ticks smoothly with zero horizontal layout jitter (`tabular-nums`) and zero re-renders of sibling composer or timeline components.
- [ ] Every authored file in Phase UI-05 is `< 300 LOC`, and `pnpm run typecheck` + `pnpm run audit:safety` pass 100%.
