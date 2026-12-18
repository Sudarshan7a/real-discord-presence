Save this as **`docs/ui/02-design-system-themes-and-motion.md`** and feed it to your coding agent right after Phase UI-01 passes its exit gates.

*(Verified against late-2026 `coss ui` styling/component APIs and `@animate-ui/cli` Base UI primitive-swapping specs.)*

---

```markdown
<!-- 02-design-system-themes-and-motion.md -->
# Phase UI-02 Specification: `coss ui` Primitives, `Animate UI` Motion Grammar & 3-Theme OKLCH System

**Target Deliverable:** Install the complete `coss ui` (Base UI) primitive set, selectively upgrade interactive primitives with `@animate-ui/cli` (`Motion`), wire global motion tempo + reduced-motion accessibility, and establish our single authoritative `themes.css` covering **Obsidian**, **Pure OLED**, **Discord Slate**, isolated **Discord Preview (Ash / Dark / Onyx)** scopes, **Density (`comfortable` / `compact` / `mini`)**, **Social Value Pillars**, and **Detection Cluster** tokens.

**Handoff Rule for Coding Agent:**
- Never fork or rewrite `coss ui` primitives from scratch—compose them and style via CSS tokens in `themes.css` and `globals.css`.
- Always respect Base UI composition APIs (`render` prop instead of Radix `asChild`, `*Popup` instead of `*Content`, explicit `GroupSeparator` inside `Group`).
- Keep every authored TypeScript/CSS file under **300 LOC** and maintain zero CSP warnings (`style-src-elem 'self'`) and zero `dangerouslySetInnerHTML`.

---

## 1. `coss ui` Primitive Installation Batch

Install the exact `coss ui` registry components needed for all V3 Phases (08–13) via `shadcn/cli`:

```bash
# 1. Initialize @coss/style base tokens & utility styles (skip overwriting your custom globals.css blindly—diff & merge)
pnpm dlx shadcn@latest add @coss/style

# 2. Core Controls & Inputs
pnpm dlx shadcn@latest add \
  @coss/button \
  @coss/group \
  @coss/input \
  @coss/input-group \
  @coss/kbd \
  @coss/label \
  @coss/select \
  @coss/slider \
  @coss/switch \
  @coss/toggle \
  @coss/toggle-group

# 3. Navigation, Layout & Visual Containers
pnpm dlx shadcn@latest add \
  @coss/badge \
  @coss/card \
  @coss/collapsible \
  @coss/scroll-area \
  @coss/segmented-control \
  @coss/separator \
  @coss/tabs \
  @coss/toolbar

# 4. Overlays, Command Palette & Notifications
pnpm dlx shadcn@latest add \
  @coss/alert-dialog \
  @coss/command \
  @coss/dialog \
  @coss/menu \
  @coss/popover \
  @coss/toast \
  @coss/tooltip

```

### Why These Specific `coss ui` Primitives Matter

* **`segmented-control`**: Ships with a built-in sliding active indicator (`data-checked` / `aria-current="page"` / `data-pressed`)—use this for Theme Switching (`Obsidian` / `OLED` / `Slate`), Library View Toggle (`Grid` / `List`), and Discord Preview Theme (`Ash` / `Dark` / `Onyx`).
* **`toolbar`**: Built on Base UI's `Toolbar.Root` with automatic roving arrow-key navigation—use this for the Live Detection Control Bar and Activity Composer action strip.
* **`tabs`**: Optically sized to match `SegmentedControl`, offering `variant="default" | "underline"` plus `TabsIndicator`—use `underline` for Activity Category Tabs and `default` for inspector sub-views.
* **`input-group` + `kbd**`: Combines search inputs with trailing `Ctrl+K` shortcut badges or URL scheme prefixes (`https://`) cleanly without alignment hacks.
* **`badge`**: Natively supports `default`, `secondary`, `outline`, `destructive`, `error`, `info`, `success`, and `warning` variants mapped directly to `coss`'s extended status tokens.
* **`toast`**: Ships both stacked `toastManager` (with stable `id` upsert deduplication) and `anchoredToastManager` (with `tooltipStyle: true` for micro-confirmations).
* **`command`**: Built natively on Base UI `Dialog` + `Autocomplete` for `Ctrl+K` Command Palette v2.

---

## 2. Selective `Animate UI` Upgrade & Motion Grammar

`Animate UI` swaps Base UI primitive imports in-place to `@animate-ui/react/primitives/base-ui` and automatically removes conflicting Base UI `data-starting-style` / `data-ending-style` CSS transitions so Motion springs never fight CSS transitions.

### A. Run Dry-Run First, Then Apply Selectively

Desktop studio menus opened 50+ times a day must feel immediate, never bouncy or theatrical. Upgrade **only** the interactive primitives where spatial continuity helps comprehension:

```bash
# Always preview diff first (requires Node >= 22.12)
pnpm dlx @animate-ui/cli@latest animate \
  dialog alert-dialog popover menu tabs switch tooltip collapsible \
  --dry-run

# Apply once diff is verified clean (no custom edits lost)
pnpm dlx @animate-ui/cli@latest animate \
  dialog alert-dialog popover menu tabs switch tooltip collapsible

```

**Explicitly DO NOT animate via CLI (`--exclude`):**

* `scroll-area`, `separator`, `badge`, `card`, `input`, `kbd` (zero motion overhead on dense list/grid surfaces).
* `virtual-library` rows (19,000+ rows must stay pure GPU-positioned virtualization with zero mount springs).

### B. Global Motion Configuration (`src/renderer/app/Providers.tsx`)

Wrap the app inside `<AnimateUIProvider tempo={0.8} reducedMotion="user">`:

* **`tempo={0.8}`**: Tightens every spring and exit tween by 20% for crisp desktop-tool responsiveness.
* **`reducedMotion="user"`**: Automatically honors Windows `prefers-reduced-motion: reduce` (overlays fade in place without scaling/sliding, disclosures snap height immediately, active tab indicators jump without sliding, looping pulses halt). Expose a Settings override (`'user' | 'always' | 'never'`) persisted in app settings.
* **Screen-Reader Safety**: Animate UI automatically marks closed `keepMounted` portals as `inert` after exit animations complete and returns focus to triggers immediately on close rather than waiting for exit completion.

### C. Shared Motion Presets (`src/renderer/lib/motion.ts`)

Export 4 named `motion` v15 spring/tween constants for custom studio surfaces (Modifier Pills, Activity Stage transitions, Live Detection HUD state morphs, and Flow Timeline cards)—never scatter arbitrary magic numbers across components:

| Preset Name | Physics / Curve | Target Use Cases |
| --- | --- | --- |
| `SPRING_MICRO` | `{ type: "spring", stiffness: 520, damping: 34, mass: 0.7 }` | Modifier pill selection, Solo-Lock badge snap, active press recovery |
| `SPRING_SNAPPY` | `{ type: "spring", stiffness: 420, damping: 32, mass: 0.85 }` | Shared-layout indicators (`layoutId`), Live HUD status badge expansion |
| `SPRING_SHEET` | `{ type: "spring", stiffness: 340, damping: 30, mass: 0.9 }` | Command Palette (`Ctrl+K`), Setup Wizard step transitions |
| `TWEEN_EXIT` | `{ duration: 0.12, ease: [0.2, 0, 0, 1] }` | All exits (always faster than entrances) |

**Strict GPU-Only Animation Rule:** Only animate compositor-safe properties (`transform`, `opacity`, `clip-path`). Never animate `width`, `height`, `top`, `left`, or `box-shadow` directly on 60/120Hz frames (use Motion `layout` projection or `scale`/`translate` transforms instead).

---

## 3. Authoritative 3-Theme OKLCH System (`src/renderer/styles/themes.css`)

`coss ui` relies on `shadcn/ui`'s CSS variable contract plus four extra semantic tokens (`--destructive-foreground`, `--info`/`--info-foreground`, `--success`/`--success-foreground`, `--warning`/`--warning-foreground`) and opaque/semi-transparent borders paired with subtle bottom shadows for depth.

### A. Token Architecture Rules

1. Define all colors in **OKLCH** for perceptual uniformity across lightness steps.
2. Map all standard `coss ui` variables (`--background`, `--foreground`, `--card`, `--popover`, `--primary`, `--secondary`, `--muted`, `--accent`, `--border`, `--input`, `--ring`, `--sidebar*`, plus `--success`, `--warning`, `--info`, `--destructive-foreground`) inside each `[data-theme="..."]` selector so **every `coss ui` component adapts automatically**.
3. Declare `@theme inline` bindings in `globals.css` so Tailwind v4 utilities (`bg-surface-1`, `text-pillar-flex`, `border-hairline`, `bg-cluster-a`) work with full IntelliSense.

### B. The 3 Studio Themes (Design Intent & Exact Surface Targets)

| Token Role | `data-theme="obsidian"` *(Default — Linear Warm-Neutral Dark)* | `data-theme="oled"` *(True `#000000` + Crisp Luminous 1px Rims)* | `data-theme="discord-slate"` *(Discord Desktop Ash / Dark Parity)* |
| --- | --- | --- | --- |
| **`--background`** *(Canvas / Surface 0)* | `oklch(0.132 0.004 260)` | `oklch(0.000 0.000 0)` *(Pure `#000`)* | `oklch(0.175 0.008 268)` |
| **`--sidebar`** *(Receded Chrome / Surface 1)* | `oklch(0.155 0.005 260)` | `oklch(0.068 0.002 260)` | `oklch(0.202 0.009 268)` |
| **`--card`** *(Elevated Card / Surface 2)* | `oklch(0.188 0.006 260)` | `oklch(0.105 0.003 260)` | `oklch(0.236 0.010 268)` |
| **`--popover`** *(Floating Overlay / Surface 3)* | `oklch(0.218 0.007 260)` | `oklch(0.145 0.004 260)` | `oklch(0.268 0.011 268)` |
| **`--foreground`** *(Primary Text)* | `oklch(0.955 0.004 260)` | `oklch(0.975 0.002 260)` | `oklch(0.955 0.005 268)` |
| **`--muted-foreground`** *(Secondary Text)* | `oklch(0.715 0.008 260)` | `oklch(0.750 0.005 260)` | `oklch(0.745 0.010 268)` |
| **`--primary`** *(Brand Blurple `#5865F2`)* | `oklch(0.577 0.209 273.9)` | `oklch(0.605 0.210 273.9)` | `oklch(0.577 0.209 273.9)` |
| **`--primary-foreground`** | `oklch(0.985 0.004 273.9)` | `oklch(0.990 0.002 273.9)` | `oklch(0.985 0.004 273.9)` |
| **`--border`** *(1px Hairline)* | `oklch(1 0 0 / 0.08)` | `oklch(1 0 0 / 0.13)` *(Raised for `#000`)* | `oklch(1 0 0 / 0.08)` |
| **`--border-specular`** *(Top-Edge Light Catch)* | `oklch(1 0 0 / 0.12)` | `oklch(1 0 0 / 0.19)` | `oklch(1 0 0 / 0.09)` |
| **`--ring`** *(Keyboard Focus)* | `oklch(0.577 0.209 273.9 / 0.75)` | `oklch(0.660 0.190 273.9 / 0.85)` | `oklch(0.577 0.209 273.9 / 0.75)` |
| **Elevation Strategy** | Subtle top specular `inset 0 1px 0` + deep dark drop shadows | Drop shadows vanish on `#000` → replace with `0 0 0 1px oklch(1 0 0 / 0.14)` luminous outer rims on Popovers, Dialogs & Toasts | Soft elevation shadows matching Discord's native desktop popouts |

### C. Required `coss ui` Status Tokens (All 3 Themes)

* `--success`: `oklch(0.695 0.165 155)` | `--success-foreground`: `oklch(0.835 0.130 155)` *(IPC Connected, Cluster A Active)*
* `--warning`: `oklch(0.775 0.162 78)` | `--warning-foreground`: `oklch(0.875 0.125 78)` *(Yield-to-Native, 90s Grace TTL, Elevation Parity Warning)*
* `--destructive`: `oklch(0.628 0.215 22)` | `--destructive-foreground`: `oklch(0.815 0.140 22)` *(Solo-Lock Guard, Destructive Reset)*
* `--info`: `oklch(0.715 0.138 215)` | `--info-foreground`: `oklch(0.840 0.105 215)` *(Cluster D Vision OCR Telemetry)*

### D. Domain-Specific Token Groups (Expose in `@theme inline`)

1. **Detection Cluster Dots** (Live HUD & Mini-Mode):
* `--cluster-a`: `oklch(0.695 0.165 155)` *(Emerald — Official Local APIs, 0% GPU)*
* `--cluster-b`: `oklch(0.630 0.198 273.9)` *(Blurple — Log Tailers)*
* `--cluster-c`: `oklch(0.775 0.162 78)` *(Amber — Window Titles & Mod Bridges)*
* `--cluster-d`: `oklch(0.715 0.138 215)` *(Cyan — Rust Vision OCR Sidecar)*
* `--cluster-manual`: `oklch(0.620 0.010 260)` *(Neutral — Manual Lock / Session Flow)*


2. **Social Value Pillar Badges** (Activity Cards — restrained 12% tinted background + 28% tinted 1px border, zero neon glow):
* `flex` (`oklch(0.805 0.145 84)` — Warm Gold)
* `lfg` (`oklch(0.765 0.135 210)` — Signal Cyan)
* `discovery` (`oklch(0.745 0.155 298)` — Mystic Violet)
* `drama` (`oklch(0.725 0.175 12)` — Tension Rose)
* `vibe` (`oklch(0.760 0.125 172)` — Calm Teal)


3. **Isolated Discord Live Preview Scopes** (`[data-discord-theme="ash" | "dark" | "onyx"]`):
* Strictly scoped to the Live Preview widget so users can test how their Rich Presence card looks in Discord **Ash** (`oklch(0.322 0.011 268)`), **Dark** (`oklch(0.220 0.008 268)`), and **Onyx** (`oklch(0.115 0.004 268)`) regardless of studio theme.
* Include `--discord-online`, `--discord-idle`, `--discord-dnd`, and `--discord-link`.


4. **Density Profiles** (`[data-density="comfortable" | "compact" | "mini"]`):
* Drive control heights (`--control-h-sm/md`), row height (`--row-h`), panel padding (`--panel-pad`), and titlebar height (`36px` standard → `28px` in `mini`) so the `360 × 210` Companion Mini-Mode reuses identical components with zero overflow.


5. **OS Window Focus & Accessibility Overrides**:
* `[data-window-focused="false"]`: Dim titlebar chrome opacity (`0.58`), soften `--border-specular`, and desaturate primary accent slightly so the studio recedes natively like Linear/Raycast when alt-tabbing into a game.
* `@media (prefers-contrast: more)` & `@media (forced-colors: active)`: Escalate hairline opacities, secondary ink lightness, and 2px high-contrast focus rings.



---

## 4. Toast, Feedback & Typography Contracts

### A. Dual Toast Providers (`src/renderer/app/Providers.tsx`)

Mount **both** `<ToastProvider position="bottom-right">` and `<AnchoredToastProvider>` at app root:

1. **Stacked Deduplicated Toasts (`toastManager`)**:
* Always pass a deterministic `id` for arbitrator/system events (e.g., `id: "presence-detected-offer"`, `id: "discord-ipc-status"`, `id: "pack-hot-reload"`).
* Calling `toastManager.add({ id: "presence-detected-offer", ... })` on subsequent detector ticks updates the toast in place, refreshes its timeout, and plays Base UI's subtle re-notify highlight instead of stacking duplicate cards.
* Supports inline action buttons (e.g., `"Apply"` + `"Ignore"` on `"Detected: Genshin Impact — Stygian Onslaught"` while `MANUAL_LOCK` is active).


2. **Anchored Micro-Toasts (`anchoredToastManager`)**:
* Use `{ data: { tooltipStyle: true }, positionerProps: { anchor: buttonRef.current, sideOffset: 6 } }` for lightweight inline confirmations ("Copied Debug Bundle", "ROI Saved to %APPDATA%", "Solo-Lock Active — Party Size Locked to 1").



### B. Typography & Mandatory `tabular-nums` Enforcement

* Body UI uses `Inter Variable` (`--font-sans` & `--font-heading`, weight `500`/`600` for headings, `-0.015em` tight tracking on titles `>= 18px`).
* Telemetry, split timers (`sessionStartedAtMs` vs. `activityStartedAtMs`), IPC coalescing countdowns (`15.0s`), confidence scores (`0.95`), keyboard shortcuts (`<Kbd>`), and ROI pixel coordinates MUST use `font-mono tabular-nums`.
* Inside the **Discord Live Preview** card only, use Discord's neutral sans stack (`"gg sans", "Inter Variable", system-ui, sans-serif`) for visual parity.

---

## 5. Base UI / `coss ui` Pitfall Cheat Sheet (Critical for Coding Agent)

Do NOT confuse `coss ui` (Base UI) with older Radix `shadcn/ui` syntax:

| Pattern | WRONG (Radix Legacy) | CORRECT (`coss ui` / Base UI) |
| --- | --- | --- |
| Polymorphic Trigger | `<DialogTrigger asChild><Button>...</Button></DialogTrigger>` | `<DialogTrigger render={<Button>...</Button>} />` |
| Dropdown Menu | `DropdownMenu`, `DropdownMenuContent` | `Menu`, `MenuTrigger`, `MenuPopup`, `MenuItem` |
| Tooltip / Popover Body | `TooltipContent`, `PopoverContent` | `TooltipPopup`, `PopoverPopup` |
| Tabs Parts | `TabsTrigger`, `TabsContent` | `Tabs`, `TabsList`, `TabsTab`, `TabsPanel`, `TabsIndicator` |
| Grouped Controls | `<ButtonGroup>` without separators | `<Group>` with explicit `<GroupSeparator />` between every control |
| Toggle vs Action Group | Using `Group` for multi-select pills | Use `<ToggleGroup>` for state toggles (Modifier Pills) and `<Group>` for action buttons |

---

## 6. Target Files Created / Modified in Phase UI-02

```text
src/renderer/
├── components/ui/                    # Generated by shadcn CLI (@coss/*) + selectively upgraded by @animate-ui/cli
├── lib/
│   └── motion.ts                     # SPRING_MICRO, SPRING_SNAPPY, SPRING_SHEET, TWEEN_EXIT (< 80 LOC)
├── store/
│   └── useThemeStore.ts              # Zustand store for theme, density, discordPreviewTheme, reducedMotion (< 120 LOC)
├── styles/
│   ├── globals.css                   # @import "tailwindcss", @theme inline bridge, Base UI scrollbar & utility rules
│   └── themes.css                    # Complete Obsidian / Pure OLED / Discord Slate + Pillars + Clusters + Density (< 280 LOC)
└── app/
    ├── Providers.tsx                 # CSPProvider -> AnimateUIProvider -> ToastProvider + AnchoredToastProvider
    └── ThemeSmokeTest.tsx            # Temporary dev verification card (removed or moved to Workbench later)

```

---

## 7. Verification & Exit Gates (Must Pass Before Phase UI-03)

* [ ] All listed `@coss/*` primitives compile cleanly under TypeScript `strict: true` with zero duplicate `@base-ui/react` versions in `pnpm-lock.yaml`.
* [ ] Animated primitives (`dialog`, `popover`, `menu`, `tabs`, `switch`, `tooltip`) open/close smoothly with zero double-animation flicker (old `data-starting-style` / `data-ending-style` classes cleanly removed by `@animate-ui/cli`).
* [ ] Switching `[data-theme]` live between **Obsidian**, **Pure OLED**, and **Discord Slate** updates every `coss ui` component instantaneously with zero layout shift; Pure OLED displays `#000000` canvas and crisp visible 1px luminous borders around Popovers and Dialogs.
* [ ] Toggling `[data-density="mini"]` cleanly compresses buttons, inputs, tabs, and badges to fit a `360 × 210` viewport without clipping.
* [ ] Repeatedly firing `toastManager.add({ id: "presence-detected-offer", ... })` updates a single toast in place instead of stacking duplicates; `anchoredToastManager` displays tooltip-style confirmation anchored to its trigger button.
* [ ] Enabling Windows Reduced Motion (or `reducedMotion="always"`) switches overlays to instant/fade transitions with zero sliding/scaling.
* [ ] `pnpm run typecheck` and `pnpm run audit:safety` both pass with zero CSP console violations.

```

<FollowUp label="Generate File 3 of 6: docs/ui/03-studio-shell-store-and-actions.md (3-pane resizable shell, custom Windows titlebar, Zustand IPC bridge & Unified Action Registry)?" query="Generate File 3 of 6: docs/ui/03-studio-shell-store-and-actions.md as a detailed AI-agent-ready specification covering the frameless Windows titlebar, react-resizable-panels v4 3-pane studio shell, Zustand v5 IPC bridge to window.presenceApi, and the Unified Semantic Action Registry."/>

```