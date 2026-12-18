Save this as **`docs/ui/04-virtual-library-and-command-palette.md`** and feed it to your coding agent after Phase UI-03 passes its exit gates.

---

````markdown
<!-- 04-virtual-library-and-command-palette.md -->
# Phase UI-04 Specification: Virtualized 19,000+ Game Library & Sub-15ms `Ctrl+K` Command Palette v2

**Target Deliverable:** Implement the dual-view virtualized game library (**Cover-Art Launcher Grid ↔ Compact Sidebar**) backed by `@tanstack/react-virtual` v3 and the **Command Palette v2 (`Ctrl+K`)** backed by `coss Command` + `fuzzysort` v4—capable of scrolling 19,000+ games at locked 60/120fps and executing compound multi-language queries (`genshin stygian dire`, `marathon cryo`, CN/JP/KR aliases) in under 15ms.

**Handoff Rule for Coding Agent:**

- Never mount all 19,000+ game rows or cards into the DOM; always virtualize through `@tanstack/react-virtual`.
- Disable Base UI's built-in linear string filter inside `coss Command` (`filter={null}`) so `fuzzysort` v4 owns all ranking and filtering without double-filtering overhead.
- Never use `dangerouslySetInnerHTML` for search match highlighting—use `fuzzysort` v4's callback form to return React `<mark>` nodes directly.
- Keep every authored TypeScript module under **300 LOC** and pass `pnpm run typecheck` + `pnpm run audit:safety`.

---

## 1. Phase Dependencies

```bash
pnpm add @tanstack/react-virtual fuzzysort
```
````

_(Ensure `fuzzysort >= 4.0.2` for ESM support, `fuzzysort.snapshot()`, NFKD diacritic stripping, lookalike character remapping, and callback highlighting.)_

---

## 2. Target Repository Layout (Phase UI-04 Scope)

```text
src/renderer/features/
├── library/
│   ├── types.ts                  # GameCatalogItem, LibraryFilterMode, PackTier UI metadata
│   ├── useLibraryCatalog.ts      # Hydrates catalog via window.presenceApi + listens to hot-reload
│   ├── LibraryToolbar.tsx        # Filter pills (All / Curated 61 / Live 28 / Pinned), inline filter, Grid/List toggle
│   ├── VirtualSidebarList.tsx    # Compact 1-lane virtual list inside Left Sidebar (40px rows)
│   ├── VirtualCoverGrid.tsx      # Responsive multi-lane Cover-Art Launcher Grid (ResizeObserver lanes)
│   ├── GameCoverCard.tsx         # Memoized cover card (artwork fallback, cluster badge, active ring, context menu)
│   └── GameContextMenu.tsx       # Shared coss Menu (Apply Default, Pin, Open Pack Override, Copy Game ID)
└── command/
    ├── searchIndex.ts            # Immutable fuzzysort v4 snapshot builder + compound query ranker (< 15ms)
    ├── HighlightText.tsx         # Zero-innerHTML React highlight renderer using fuzzysort callback
    ├── CommandPalette.tsx        # coss CommandDialog + prefix scopes (> / @) + keyboard execution
    └── CommandResultRow.tsx      # Memoized result row (thumbnail/icon, breadcrumb, Pillar/Cluster/Kbd tags)

```

---

## 3. Dual-View Virtualized Game Library (19,000+ Titles)

### A. Surface Placement & View Modes (`useShellStore.libraryViewMode`)

Both views share the exact same filtered/sorted game array and `selectedGameId` state, toggled via `Mod+G` (from `actionRegistry.ts`) or a compact `coss SegmentedControl` (`LayoutGrid` / `List`):

1. **Compact Sidebar List (`list` — default in Left Sidebar):**

- Always available in the Left Sidebar (`248px` default width) for fast switching while keeping the Activity Stage Composer visible in the Center Pane.
- Row height: fixed `40px` (`32px` in `compact` density), `overscan: 10`, `lanes: 1`.
- Row anatomy:
- `26×26px` rounded (`rounded-sm`) game icon with deterministic monogram fallback.
- Single-line truncated game title (`text-[13px] font-medium`).
- Subtle trailing status indicators: 6px Detection Cluster dot (`--cluster-a..d`) for the 28 live-detectable games, a crisp `Pin` icon when pinned, and a primary accent indicator bar (`2px` left edge) when this game is the **currently live Discord presence**.

2. **Cover-Art Launcher Grid (`grid` — expanded in Center Stage / Library Browser):**

- Triggered when toggling `Mod+G` or clicking the Library header expand button, swapping the center workspace cleanly into a high-craft game launcher view without losing sidebar controls.
- Dynamic columns (`lanes`): Compute `lanes = Math.max(2, Math.floor((containerWidth + GAP) / (MIN_CARD_WIDTH + GAP)))` via a `ResizeObserver` on the scroll viewport (`MIN_CARD_WIDTH = 164px`, `GAP = 12px`).
- Card aspect geometry: `3:4` cover art container (`aspect-[3/4]`, `rounded-lg`, `overflow-hidden`) + compact 2-line footer (`48px` fixed height) so every row height is strictly deterministic (`Math.round(colWidth * (4 / 3)) + 48`).
- Whenever `containerWidth` changes `lanes` or card height, call `virtualizer.measure()` cleanly.

### B. Filter, Sort & Priority Grouping (`LibraryToolbar.tsx`)

Provide instant zero-jank filtering above the virtualizer:

- **Quick Filter Tabs (`coss SegmentedControl` or compact pills):**
- `All` (19,000+ full catalog)
- `Flagship` (61 late-2026 curated titles + user overrides)
- `Live Auto` (28 Cluster A/B/C/D passive-detection games)
- `Pinned` (user-favorited + recent games)

- **Sort Order:** Always float **Currently Active Presence → Running Detected Process → Pinned → User Pack Overrides (`%APPDATA%\packs\`) → Bundled Curated 61 → Alphabetical Long Tail**.
- **Inline Filter Box:** `coss InputGroup` with `Search` icon, clear button, and live match counter (`font-mono tabular-nums`, e.g., `61 / 19,412`), delegating queries to the same `fuzzysort` v4 game snapshot as `Ctrl+K`.

### C. `@tanstack/react-virtual` v3 Implementation Rules

- **Scroll Restoration:** Store the last `scrollOffset` per view mode in a ref/map (or pass `initialOffset` on remount). When switching `list` ↔ `grid` with a selected game, call `virtualizer.scrollToIndex(selectedIndex, { align: "center" })` so the user never loses context.
- **GPU-Only Positioning:** Position virtual items strictly via `transform: translateY(${virtualItem.start}px)` (never animating `top`/`height`). For multi-lane grids, compute `left` / `width` percentage per `virtualItem.lane` inside the `lanes` count.
- **Zero Mount Animations on Rows:** Explicitly forbid Framer/Motion mount springs on virtualized rows/cards so rapid mouse-wheel scrubbing across 19,000 rows stays flat at `< 4ms/frame`.
- **Keyboard Parity:** Support `ArrowUp` / `ArrowDown` (plus `ArrowLeft` / `ArrowRight` in Grid mode) to move selection with `virtualizer.scrollToIndex(nextIndex, { align: "auto" })`, `Enter` to open in Activity Stage Composer, and `Shift+Enter` to immediately push the game's default presence.

### D. Cover-Art Card Polish (`GameCoverCard.tsx`)

- Wrap in `React.memo` with strict primitive/ID props so unrelated IPC timer ticks never re-render visible cards.
- **Tactile Surface Details:**
- `1px` top specular catch (`shadow-[inset_0_1px_0_0_var(--border-specular)]`) and crisp `border border-border`.
- Hover micro-lift: compositor-only `transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:border-border-strong`.
- Active live presence card receives a restrained `ring-1 ring-primary` + small top-left `LIVE` emerald/blurple pill—never neon drop glows.
- Top-right corner pill shows Cluster tier (`API`, `LOG`, `MOD`, `OCR`) with the matching `--cluster-*` dot when live detection is available, plus a subtle `Override` indicator if resolved from Tier 1 (`%APPDATA%\packs\`).

- **CSP-Safe Artwork & Fallback:**
- Validate cover URLs strictly (`https://` or local bundled asset scheme).
- Always use `<img loading="lazy" decoding="async" draggable={false} ... />` inside an explicit aspect-ratio box to guarantee zero CLS.
- If artwork is missing or fails `onError`, render a crisp matte-dark monogram plate (2-letter game initials in `Inter Variable` 600 over a subtle deterministic low-chroma OKLCH tint derived from `gameId` hash—never loud random colors).

- **Right-Click Context Menu (`GameContextMenu.tsx`):** Attach `coss Menu` / context trigger offering: _Open in Stage Composer_, _Apply Default Presence Now_, _Pin / Unpin_, _Edit User Pack Override_, and _Copy Discord App ID_ (with `anchoredToastManager` `"Copied"` micro-toast).

---

## 4. Sub-15ms `Ctrl+K` Command Palette v2 (`coss Command` + `fuzzysort` v4)

### A. Unified Search Index Architecture (`searchIndex.ts`)

Maintain pre-computed immutable `fuzzysort.snapshot()` indexes outside React state (module-scoped singleton updated only on initial hydration and `%APPDATA%\packs\` `onPacksReloaded` events):

1. **Snapshot 1 — Actions Snapshot (`actionsSnapshot`):** Built from `actionRegistry.ts` (`label`, `keywords`, `category`).
2. **Snapshot 2 — Curated Activities & Flows Snapshot (`activitiesSnapshot`):** Flattened entries for every activity, boss/mode, and high-value modifier across the 61 flagship packs + user overrides + saved Session Flows.

- Store a composite target string combining multi-region aliases + activity + modifier shorthands (e.g., `"Genshin Impact 原神 gi · Stygian Onslaught · Dire Fearless Solo"` or `"Marathon · Cryo Archive · Extraction"`), alongside structured display fields so compound queries like **`genshin stygian dire`** or **`marathon cryo`** resolve in a single `fuzzysort.go()` pass.

3. **Snapshot 3 — 19,000+ Games Snapshot (`gamesSnapshot`):** Built with `fuzzysort.snapshot(games, { keys: ['title', 'aliasesJoined', 'genreArchetype'] })` so English, CN, JP, KR, and community shorthand aliases match automatically (benefiting from `fuzzysort` v4's built-in NFKD diacritic stripping and lookalike character remapping).

### B. Query Execution & Ranking Contract (`queryCommandPalette(rawQuery, ctx)`)

- **Prefix Scopes (Raycast Pattern):**
- `>` prefix (e.g., `> lock`, `> oled`): Search **Actions Snapshot** only.
- `@` prefix (e.g., `@ val`, `@ cs2`): Filter **Games Snapshot** strictly to the 28 live-detectable Cluster A–D titles.
- `/` prefix (e.g., `/ dire`, `/ ranked`): Search **Activities** scoped strictly to the currently selected/active game.
- No prefix: Run parallel fast lookups across Actions (`limit: 5`), Curated Activities/Flows (`limit: 12`), and Games (`limit: 20`) with `threshold: 0.35`.

- **Empty Query Zero-State:** Remember `fuzzysort` v4 removed `options.all` and returns results on empty strings—**bypass `fuzzysort.go` when `rawQuery.trim() === ""**` and instead render a curated zero-state with three instant sections:

1. **Recent & Pinned Games** (up to 5)
2. **Quick Presence Actions** (`Toggle Manual Lock`, `Toggle Yield to Native`, `Pop Out Mini-Mode`, `Cycle Studio Theme`)
3. **Saved Session Flows** (up to 3)

- **Custom Ranking Boosts (`scoreFn`):**
- Boost Tier 1 User Overrides (`+0.12`) and Tier 2 Curated 61 Flagships (`+0.08`) over the 19,000-game archetype long tail so typing `"genshin"` or `"valorant"` never loses to obscure substring collisions.
- Boost currently running/recently played games (`+0.10`) and pinned games (`+0.06`).

- **Cleanup Discipline:** Call `fuzzysort.cleanup()` on catalog reload before rebuilding snapshots to keep Electron renderer memory flat.

### C. Zero-`innerHTML` Match Highlighting (`HighlightText.tsx`)

Never generate HTML strings (`fuzzysort.highlight(res, '<b>', '</b>')`). Always pass a React callback to `result.highlight(...)`:

```tsx
// Conceptual pattern for coding agent — 100% CSP & XSS safe
const parts = result.highlight((match, index) => (
  <mark
    key={index}
    className="bg-transparent font-semibold text-foreground underline decoration-primary/70 underline-offset-2"
  >
    {match}
  </mark>
));
```

Render `parts` directly inside `<span>{parts}</span>`. For multi-key results (`result[0]` for title, `result[1]` for alias), fall back cleanly to displaying the matched alias in a muted inline pill (e.g., `alias: 原神`) when the match occurred on a non-English alias rather than the English title.

### D. `coss Command` Composition & Keyboard UX (`CommandPalette.tsx`)

Compose strictly with `coss ui`'s Base UI `Command` suite:

- `CommandDialog` (controlled by `useShellStore.isCommandPaletteOpen`, toggled by `Mod+K` and `Escape`)
- `CommandDialogPopup` (`max-w-[600px]`, `bg-popover`, crisp 1px rim in Pure OLED, animated via `Animate UI` `SPRING_SHEET`)
- `Command` with **`filter={null}`** (critical: prevents Base UI `Autocomplete` from re-filtering our `fuzzysort` output)
- `CommandInput` with scope pill badge (`Actions` / `Live Games` / `Current Game` when `>` / `@` / `/` is typed; pressing `Backspace` on an empty scoped query clears the scope cleanly)
- `CommandPanel` + `CommandList` (`max-h-[380px]`, smooth Base UI `ScrollArea` using `.base-ui-disable-scrollbar`)
- `CommandGroup` + `CommandGroupLabel` (`Actions`, `Activities & Presets`, `Games`, `Session Flows`)
- `CommandItem` using **`onClick`** (Base UI convention—NOT Radix `onSelect`):
- **Standard `Enter` / Click:**
- On an **Action** → executes `action.execute(ctx)` and closes palette.
- On a **Game** → selects game in `useShellStore`, switches workspace to `'stage'`, and focuses the Activity Stage Composer.
- On an **Activity Preset** (e.g., `Genshin Impact · Stygian Onslaught (Dire)`) → selects the game, pre-populates that exact activity + modifier slots (respecting Solo-Lock rules), and closes palette.

- **`Shift+Enter` Fast-Apply Modifier:** Immediately composes and pushes the selected Game/Activity preset directly to Discord IPC without needing a second click in the Stage Composer, firing a subtle confirmation toast.

- `CommandFooter`: Compact bottom legend showing `<Kbd>↵</Kbd> Open`, `<Kbd>⇧↵</Kbd> Apply Now`, `<Kbd>></Kbd> Actions`, `<Kbd>@</Kbd> Live Games`, plus an optional dev-mode timing readout (`2.4ms · 19,412 indexed` in `font-mono tabular-nums`).

---

## 5. Edge Cases & Polish Details

1. **Hotkey & Focus Restoration:** Closing `Ctrl+K` with `Escape` returns focus cleanly to the previously focused element (handled automatically by Base UI `Dialog` + `Animate UI`).
2. **Pack Hot-Reload Sync:** When `presenceBridge.ts` receives `onPacksReloaded` from `%APPDATA%\packs\`, rebuild `activitiesSnapshot` and `gamesSnapshot` asynchronously on an idle tick (`queueMicrotask` / `requestIdleCallback`) so typing or scrolling never hitches.
3. **Debounce Discipline:** Do **NOT** add a sluggish 300ms debounce to `Ctrl+K`—`fuzzysort.snapshot()` runs in `< 5ms`, so wrap the query state update in React 19's `useDeferredValue(query)` instead. The input cursor stays 100% instant while results stream smoothly on the next paint.
4. **Strict Security Check:** Verify all external Discord/IGDB cover artwork URLs against `^https://` before assigning to `<img src>`. Never interpolate untrusted pack strings into CSS `url(...)` or HTML.

---

## 6. Verification & Exit Gates (Must Pass Before Phase UI-05)

- [ ] Load a synthetic/real dataset of **19,000+ games** + 61 flagship packs and verify `< 60` mounted DOM item nodes in both Compact Sidebar (`list`) and Cover-Art Launcher Grid (`grid`) views.
- [ ] Rapidly scroll and resize the Electron window in Grid mode: `lanes` recalculates cleanly, zero white-flash gaps appear, and FPS remains locked at 60/120fps.
- [ ] Toggling `Mod+G` (`list` ↔ `grid`) preserves the active game selection and scrolls it into view cleanly.
- [ ] Open `Ctrl+K` and run compound queries (`"genshin stygian dire"`, `"marathon cryo"`, non-Latin alias queries, `"> oled"`, `"@ cs2"`): search execution time stays strictly **`< 15ms`** (measured via `performance.now()`).
- [ ] Pressing `Enter` opens the game/activity in the Stage Composer; pressing `Shift+Enter` pushes the presence directly via `window.presenceApi`.
- [ ] Inspect DOM of highlighted `Ctrl+K` results: `<mark>` tags are rendered via React nodes with zero `dangerouslySetInnerHTML` anywhere in `src/renderer/`.
- [ ] Triggering a mock `%APPDATA%\packs\` hot-reload updates both the virtual library and `Ctrl+K` snapshots without restarting the app or leaking memory.
- [ ] Every authored file in Phase UI-04 is `< 300 LOC`, and `pnpm run typecheck` + `pnpm run audit:safety` pass 100%.
