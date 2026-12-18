# Universal Discord Game Presence Emulator — UI Master Specification & Agent Handoff Index

**Design Philosophy ("Tactile Utility"):** A matte-dark, keyboard-first Windows desktop studio inspired by Linear, Raycast, and modern Discord—zero gamer RGB clutter, 4-level OKLCH luminance surfaces (**Obsidian**, **Pure OLED**, **Discord Slate**), crisp `1px` specular borders, restrained GPU spring physics, and `tabular-nums` precision telemetry.

**Architectural Strategy:** Library-first desktop engineering. Instead of hand-rolling 25+ fragile primitives, the renderer runs on **React 19 + Tailwind CSS v4 + `coss ui` (Base UI) + `Animate UI` (`Motion`)** via `electron-vite`, leaving the Electron Main process, native Windows named pipes (`\\.\pipe\discord-ipc-0..9`), Zod pack schemas, and Rust Vision Sidecar untouched.

---

## 1. Complete UI Specification Map & Phase Checklist

Execute strictly in order. Do not start Phase `N+1` until every Exit Gate in Phase `N` passes.

| Phase     | Spec File                                                                                            | Core Deliverables                                                                                                                                                                                                                                                                                               | New Dependencies                                                                                                                                                                                                        | Status |
| :-------- | :--------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----: |
| **UI-01** | [`phase 1.md`](./phase%201.md) | `electron-vite` (Main/Preload/Renderer), React 19, Tailwind v4 (`@tailwindcss/vite`), local Inter Variable + JetBrains Mono, strict CSP + Base UI `<CSPProvider disableStyleElements>`, `components.json` (`@coss` registry) | `react`, `react-dom`, `zustand`, `lucide-react`, `motion`, `@animate-ui/react`, `@fontsource-variable/inter`, `@fontsource/jetbrains-mono`, `electron-vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite` | [ ] |
| **UI-02** | [`phase 2.md`](./phase%202.md) | All `@coss/*` primitives via `shadcn/cli`, selective `@animate-ui/cli` motion upgrades, `<AnimateUIProvider tempo={0.8}>`, `themes.css` (Obsidian / Pure OLED / Discord Slate + Ash/Dark/Onyx preview + Density + Pillar/Cluster tokens), dual Toast providers | `@coss/*` registry primitives (via `shadcn/cli`) | [ ] |
| **UI-03** | [`phase 3.md`](./phase%203.md) | Frameless 36px Windows titlebar, 3-pane `react-resizable-panels` v4 shell with pixel/relative resize behavior & persisted layout, Zustand v5 IPC store (`presenceBridge.ts`), Unified Semantic Action Registry (15 core actions + global hotkeys) | `react-resizable-panels` (`>= 4.27`) | [ ] |
| **UI-04** | [`phase 4.md`](./phase%204.md) | Dual-view 19,000+ game virtualizer (Compact Sidebar List ↔ Cover-Art Launcher Grid with `ResizeObserver` lanes), `Ctrl+K` Command Palette v2 (`coss Command` + `fuzzysort` v4 snapshots, `< 15ms` compound multi-language queries, `>`/`@`/`/` scopes) | `@tanstack/react-virtual`, `fuzzysort` (`>= 4.0.2`) | [ ] |
| **UI-05** | [`phase 5.md`](./phase%205.md) | Activity Stage Composer (Category tabs, Social Value Pillar cards, animated Modifier Pills, Solo-Lock guard, `https://` URLs/Buttons), Dual Discord Live Preview (Member Row + Profile Card, `status_display_type` 0/1/2, Ash/Dark/Onyx), `@dnd-kit/react` horizontal Flow Timeline (`±20%` jitter, `autoStep`) | `@dnd-kit/react`, `@dnd-kit/helpers`, `@dnd-kit/abstract`, `@dnd-kit/dom` | [ ] |
| **UI-06** | [`phase 6.md`](./phase%206.md) | Docked 42px Live Detection Control Bar, `360 × 210` Companion Mini-Mode (`#/mini`), Cluster D Visual ROI Calibration Studio (`<canvas>` + `screen-edge`/`virtual-16x9` + live OCR test), 1-Click Setup & Health Wizards (Valve GSI, Forza UWP, Elevation), Settings Dialog, Dev-only Workbench | _(None — uses installed stack)_ | [ ] |

---

## 2. Alignment Map: UI Phases ↔ V2 / V3 Specifications

| V2 / V3 Requirement                                                                                         | Covered By          |
| :---------------------------------------------------------------------------------------------------------- | :------------------ |
| V2 Design System (Obsidian / Pure OLED / Discord Slate, `tabular-nums`, Quiet Hours, AFK, Debug Bundle)     | UI-01, UI-02, UI-06 |
| V3-08 Activity Stage Composer, Social Value Pillars, Solo-Lock Guard, Dual Library & Dual Live Preview      | UI-04, UI-05        |
| V3-09 Visual Session Flow Timeline (`±20%` jitter, `autoStep`) & `Ctrl+K` Command Palette v2                | UI-04, UI-05        |
| V3-10 Live Detection Control Bar, Manual Lock Toasts, Yield-to-Native & `360 × 210` Companion Mini-Mode     | UI-03, UI-06        |
| V3-12 Cluster D Visual ROI Calibration Studio (`screen-edge` vs. `virtual-16x9`, `%APPDATA%\packs\` export) | UI-06               |
| V3-13 Safety Audit, 1-Click Setup & Health Wizards (Valve GSI, Forza UWP, Elevation Parity) & Release QA    | UI-01, UI-06        |

---

## 3. Non-Negotiable Global Rules (Coding Agent Quick Reference)

Every single PR and phase implementation MUST obey these hard rules without exception:

1. **Package Manager & Hygiene:** `pnpm` exclusively (never `npm`/`yarn`). TypeScript `strict: true` with zero `any` leaks. Target **`< 300 LOC`** per authored file.
2. **Section 3 Anti-Cheat, Security & Privacy Invariants:**
   - Zero memory/process intrusion, zero DLL/DirectX/Vulkan hooks.
   - Electron `contextIsolation: true`, `nodeIntegration: false`, `webSecurity: true`, strict CSP (`style-src-elem 'self'`).
   - Zero external CDNs (all fonts bundled locally via `@fontsource*`).
   - Zero `dangerouslySetInnerHTML` or raw `innerHTML` anywhere in `src/renderer/` (use `fuzzysort` v4 callback highlighting).
   - Strict `https://` validation for external artwork and clickable URLs; open links only via sanitized Main IPC.
   - Never display raw IPv4 addresses or private chat strings in Rich Presence, HUD, or exported Debug Bundles.
   - Local server/wizard configs bind strictly to `127.0.0.1` (never `0.0.0.0`).
3. **Modern Library API Discipline (Prevent Legacy Hallucinations):**
   - **`coss ui` (Base UI):** Use `render={<Button />}` (NOT Radix `asChild`), `Menu` / `MenuPopup` (NOT `DropdownMenuContent`), `PopoverPopup` / `TooltipPopup`, `CommandItem` with `onClick` (NOT `onSelect`), and `filter={null}` on `Command`. Wrap root in `<CSPProvider disableStyleElements>` + `isolation: isolate`.
   - **`react-resizable-panels` v4:** Use `Group`, `Panel`, `Separator`, `orientation="horizontal"`, `useDefaultLayout`, `usePanelRef`, bare numbers for pixels (`minSize={204}`), and `groupResizeBehavior="preserve-pixel-size"` on side panes.
   - **`fuzzysort` v4:** Use `fuzzysort.snapshot()`, bypass `fuzzysort.go()` on empty strings (`options.all` is removed), call `fuzzysort.cleanup()` on pack hot-reload, and highlight via React callback.
   - **`@dnd-kit/react`:** Use `DragDropProvider`, `useSortable` from `@dnd-kit/react/sortable`, `move` from `@dnd-kit/helpers`, `RestrictToHorizontalAxis`, and `RestrictToElement.configure({ element: () => ref.current })` (function form required).
4. **Performance & Accessibility Contracts:**
   - Never subscribe to whole Zustand stores; use atomic selectors or `useShallow`.
   - Never store ticking seconds in Zustand; isolate `1000ms` intervals inside `<ElapsedTimer />` (`font-mono tabular-nums`).
   - Zero mount animations on virtualized 19,000-row game items.
   - Full keyboard navigation + `prefers-reduced-motion` parity across every interactive control.

---

## 4. Copy-Paste Starter Prompts for Your AI Coding Agent

Always attach **`docs/HANDOFF-V3-TO-V4.md`**, **`docs/ui/README.md`**, and the **active phase file** when starting a coding session.

### Prompt — Phase UI-01 (Scaffold & Strict CSP)

> Read `docs/HANDOFF-V3-TO-V4.md`, `docs/ui/README.md`, and `docs/ui/01-renderer-scaffold-and-csp.md`. Implement Phase UI-01 completely: configure `electron-vite` + React 19 + Tailwind CSS v4 (`@tailwindcss/vite`), local Inter Variable & JetBrains Mono fonts, `components.json` for `@coss`, strict Electron CSP (`style-src-elem 'self'`), and `<CSPProvider disableStyleElements>`. Preserve all existing Main, Preload, and Shared code untouched. Run `pnpm run typecheck`, `pnpm run audit:safety`, and verify all 6 Exit Gates before finishing.

### Prompt — Phase UI-02 (`coss ui`, `Animate UI` & 3-Theme OKLCH)

> Read `docs/ui/README.md` and `docs/ui/02-design-system-themes-and-motion.md`. Implement Phase UI-02: install the listed `@coss/*` primitives via `shadcn/cli`, selectively upgrade interactive overlays/tabs/switches via `@animate-ui/cli` (verify `--dry-run` first so no conflicting CSS transitions remain), configure `<AnimateUIProvider tempo={0.8} reducedMotion="user">`, dual Toast providers, `src/renderer/lib/motion.ts`, and `src/renderer/styles/themes.css` (Obsidian, Pure OLED, Discord Slate, Ash/Dark/Onyx preview scopes, Density, Pillars, Clusters). Verify all Exit Gates.

### Prompt — Phase UI-03 (3-Pane Shell, Zustand Bridge & Action Registry)

> Read `docs/ui/README.md` and `docs/ui/03-studio-shell-store-and-actions.md`. Implement Phase UI-03: build the frameless 36px Windows `Titlebar`, 3-pane `react-resizable-panels` v4 `StudioShell` (using v4 `Group`/`Panel`/`Separator`/`useDefaultLayout`/`preserve-pixel-size`), StrictMode-safe `presenceBridge.ts` + Zustand v5 stores (`usePresenceStore`, `useShellStore`), and the Unified Semantic Action Registry (all 15 core actions + `useGlobalHotkeys`). Keep all modules under 300 LOC and verify every Exit Gate.

### Prompt — Phase UI-04 (19,000+ Virtual Library & `Ctrl+K` Palette v2)

> Read `docs/ui/README.md` and `docs/ui/04-virtual-library-and-command-palette.md`. Implement Phase UI-04: build the dual-view `@tanstack/react-virtual` library (`VirtualSidebarList` ↔ `VirtualCoverGrid` with `ResizeObserver` lanes, scroll restoration, monogram fallbacks, and context menu) and the `coss Command` + `fuzzysort` v4 Command Palette v2 (`searchIndex.ts` snapshots, `< 15ms` compound queries, `>`/`@`/`/` scopes, zero-`innerHTML` callback highlighting, `Enter` open vs. `Shift+Enter` fast-apply). Verify all Exit Gates with a 19,000+ game benchmark.

### Prompt — Phase UI-05 (Stage Composer, Dual Live Preview & Flow Timeline)

> Read `docs/ui/README.md` and `docs/ui/05-stage-composer-preview-and-flow-timeline.md`. Implement Phase UI-05: build the `StageComposer` (category tabs, Social Value Pillar cards, `Motion` layout-animated Modifier Pills, Solo-Lock enforcement guard, advanced `status_display_type`/URLs/Buttons drawer), `DiscordLivePreview` (`DiscordMemberRow` + `DiscordProfileCard` + isolated Ash/Dark/Onyx switcher + leaf `ElapsedTimer`), and `@dnd-kit/react` horizontal `FlowTimeline` (`RestrictToHorizontalAxis`, function-wrapped `RestrictToElement`, `DragOverlay`, `±20%` jitter, `autoStep`). Verify all Exit Gates.

### Prompt — Phase UI-06 (Live HUD, Mini-Mode, ROI Studio, Wizards & QA)

> Read `docs/ui/README.md` and `docs/ui/06-detection-hud-mini-mode-roi-and-wizards.md`. Implement Phase UI-06: build the docked 42px `DetectionControlBar`, `#/mini` `360 × 210` `CompanionMiniWindow` (zero heavy catalog hydration), Cluster D `RoiCalibrationStudio` (`<canvas>` draw/drag/8-handle resize, `screen-edge` vs. `virtual-16x9` guides, live sidecar OCR test, Zod-validated `%APPDATA%\packs\` export), `SetupHealthWizard` (Valve GSI `127.0.0.1`, Forza UWP loopback, Elevation Parity), `SettingsDialog`, and `import.meta.env.DEV`-only `DsWorkbench`. Run the full Final V3 UI Release QA checklist.

---

## 5. Master Verification Gate Commands

Run these before merging any UI phase and before cutting `v3.0.0`:

```bash
pnpm run typecheck        # Strict TypeScript check across main, preload, shared & renderer
pnpm run test             # Vitest unit tests (including roiMath, searchIndex & ActivityComposer parity)
pnpm run validate:packs   # Zod schema & alias validation across all curated + archetype packs
pnpm run audit:safety     # Section 3 anti-cheat, loopback, CSP & zero-innerHTML scanner
pnpm run build            # Production electron-vite + Windows NSIS / portable .exe build
```
