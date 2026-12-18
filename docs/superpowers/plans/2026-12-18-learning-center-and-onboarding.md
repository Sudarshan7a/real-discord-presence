# Learning Center, Guided Onboarding Tour & Full Architecture Docs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver an end-to-end learning system for Presence Studio: fix live UI/IPC gaps so Advanced RPC and Discord Preview themes work live, build an in-app **Learning Center** workspace (`Ctrl+4` / Titlebar button), build a step-by-step **Interactive Guided Onboarding Spotlight Tour** with prerequisites, and author a complete Markdown + offline HTML learning suite explaining every feature, dot color, Bridge/Stub/Timeline, under-the-hood function, knowledge source, and Discord-change maintenance playbook.

**Architecture:** Modular React 19 + TypeScript + Base UI renderer views (`src/renderer/features/learning/*` and `src/renderer/features/onboarding/*`) kept strictly under 300 LOC per file with zero `innerHTML` or external CDN usage so `scripts/audit-safety.mjs` stays green. Backend advanced RPC overrides flow through the Single Source of Truth `IpcInvokeMap` (`src/shared/ipc-contract.ts`) into `PriorityArbitrator` (`src/core/priority-arbitrator.ts`) and `PresenceManager`. Static documentation lives in `docs/learning-guide/` with an offline interactive HTML companion built purely with safe DOM APIs (`createElement` / `textContent`).

**Tech Stack:** Electron 33, React 19, TypeScript 5.7 (`strict: true`, `noUncheckedIndexedAccess: true`), Zustand 5, Tailwind CSS v4 + Base UI, Vitest, `pnpm`.

## Global Constraints

- Always use **`pnpm`** (`pnpm typecheck`, `pnpm test`, `pnpm run audit:safety`, `pnpm build`), never `npm` or `npx`.
- Keep every source file concise (`~250–300 LOC` soft cap).
- Strict `src/shared/ipc-contract.ts` lock across main, preload, and renderer.
- Zero `innerHTML`, `dangerouslySetInnerHTML`, `eval`, `new Function`, `shell: true`, or external font CDNs (`scripts/audit-safety.mjs` must pass with 0 violations).
- Commit every completed task locally with `git commit`; never push to remote.

## Review Focus

1. **CSP & Safety Audit Parity:** Learning Center search highlighting, HTML interactive guide, and Onboarding overlay must never use `dangerouslySetInnerHTML`, `.innerHTML =`, or external Google Fonts/CDNs.
2. **Backwards Compatibility on `setManualActivity`:** Existing callers pass 2–3 args `(activityId, slots, lock)`; adding optional `overrides?: ManualActivityOverrides` as the 4th parameter must preserve all existing tests and runtime callers (`FlowTimeline`, `CommandPalette`, `MiniQuickPresetMenu`).
3. **Preview CSS Theme Tokens (`Ash / Dark / Onyx`):** Preview components reference `--preview-*` custom properties while `themes.css` defined `--discord-*`; aliasing `--preview-*` inside `[data-discord-theme]` ensures all 3 preview scopes render distinct backgrounds and contrast without breaking `--discord-online`.
4. **Target Element Missing / Resize Edge Cases in Onboarding Tour:** If the sidebar or inspector panel is collapsed when the user clicks "Tour", `OnboardingTour` must either expand/switch workspace cleanly or fall back to a centered step card instead of throwing or locking the viewport.
5. **Solo-Locked & Invalid URL Guards on Advanced RPC Apply:** Applying draft overrides from `StageComposer` must still clamp text to 128 chars, strip invalid/non-`https://` URLs, clamp buttons to 2, and suppress `party` when `soloLocked === true`.

---

### Task 1: Fix Preview Theme Tokens, Titlebar Settings Trigger, Tooltip & Advanced RPC Apply Wiring

**Files:**
- Modify: `src/renderer/styles/themes.css`
- Modify: `src/renderer/store/useShellStore.ts`
- Modify: `src/renderer/app/App.tsx`
- Modify: `src/renderer/components/shell/Titlebar.tsx`
- Modify: `src/renderer/features/hud/DetectionControlBar.tsx`
- Modify: `src/shared/types.ts`
- Modify: `src/shared/ipc-contract.ts`
- Modify: `src/core/priority-arbitrator.ts`
- Modify: `electron/main/v3-ipc-handlers.ts`
- Modify: `electron/preload.ts`
- Modify: `src/renderer/types/presence-api.d.ts`
- Modify: `src/renderer/features/composer/StageComposer.tsx`
- Test: `tests/v3/priority-arbitrator.test.ts`

**Interfaces:**
- Produces: `ManualActivityOverrides` in `src/shared/types.ts` (`statusDisplayType?`, `detailsUrl?`, `stateUrl?`, `largeImageOverride?`, `largeUrl?`, `smallImageOverride?`, `smallUrl?`, `buttons?`, `partySize?`, `timerMode?`, `countdownSeconds?`, `resetActivityTimer?`).
- Updates: `PriorityArbitrator.setManualActivity(activityId, slots, lock = true, overrides?: ManualActivityOverrides)` and `'arbitrator:setManualActivity'` in `IpcInvokeMap`.
- Updates: `useShellStore` adds `isSettingsOpen: boolean` and `setSettingsOpen(open: boolean)`.

- [ ] **Step 1: Write failing test in `tests/v3/priority-arbitrator.test.ts` for `ManualActivityOverrides`**
- [ ] **Step 2: Run `pnpm test tests/v3/priority-arbitrator.test.ts` to verify failure**
- [ ] **Step 3: Add `--preview-*` variable aliases in `themes.css`, `isSettingsOpen` in `useShellStore`/`App`/`Titlebar`, fix mini-mode tooltip in `DetectionControlBar`, and wire `ManualActivityOverrides` through `types.ts`, `ipc-contract.ts`, `priority-arbitrator.ts`, `v3-ipc-handlers.ts`, `preload.ts`, `presence-api.d.ts`, and `StageComposer.tsx`**
- [ ] **Step 4: Run `pnpm run audit:safety; pnpm typecheck; pnpm test tests/v3/priority-arbitrator.test.ts` to verify PASS**
- [ ] **Step 5: Commit locally (`git commit`)**

---

### Task 2: Build In-App Learning Center Workspace (`Ctrl+4` & Titlebar "Learn")

**Files:**
- Create: `src/renderer/features/learning/learningCatalogData.ts`
- Create: `src/renderer/features/learning/ArchitectureDeepDive.tsx`
- Create: `src/renderer/features/learning/FunctionEncyclopedia.tsx`
- Create: `src/renderer/features/learning/MaintenancePlaybook.tsx`
- Create: `src/renderer/features/learning/LearningCenter.tsx`
- Modify: `src/renderer/store/useShellStore.ts`
- Modify: `src/renderer/actions/types.ts`
- Modify: `src/renderer/actions/actionRegistry.ts`
- Modify: `src/renderer/components/shell/StudioShell.tsx`
- Modify: `src/renderer/components/shell/Titlebar.tsx`
- Test: `tests/learning-center-data.test.ts`

**Interfaces:**
- Produces: `WorkspaceView` includes `'learn'`, `ActionId` includes `'nav.learn'` (`Mod+4`).
- Produces: `CLUSTER_GUIDE_ITEMS`, `FEATURE_MANUAL_SECTIONS`, `ARCHITECTURE_LAYERS`, `FUNCTION_ENCYCLOPEDIA`, `KNOWLEDGE_SOURCES`, and `DISCORD_CHANGE_PLAYBOOK` exported cleanly for tests and docs parity.

- [ ] **Step 1: Write failing test `tests/learning-center-data.test.ts` verifying dot colors (A/B/C/D/Manual), Bridge/Stub/Flow/Advanced RPC guides, function encyclopedia coverage across all core directories, knowledge sources, and Discord change repair playbooks**
- [ ] **Step 2: Run `pnpm test tests/learning-center-data.test.ts` to confirm failure**
- [ ] **Step 3: Implement `learningCatalogData.ts` and modular Learning Center UI tabs (`LearningCenter.tsx`, `ArchitectureDeepDive.tsx`, `FunctionEncyclopedia.tsx`, `MaintenancePlaybook.tsx`) + Titlebar `"Learn"` button and `nav.learn` action**
- [ ] **Step 4: Run `pnpm run audit:safety; pnpm typecheck; pnpm test tests/learning-center-data.test.ts; pnpm build` to verify PASS**
- [ ] **Step 5: Commit locally (`git commit`)**

---

### Task 3: Build Interactive Guided Onboarding Spotlight Tour ("Tour" Button & Step Prerequisites)

**Files:**
- Create: `src/renderer/features/onboarding/tourSteps.ts`
- Create: `src/renderer/features/onboarding/OnboardingTour.tsx`
- Modify: `src/renderer/store/useShellStore.ts`
- Modify: `src/renderer/actions/types.ts`
- Modify: `src/renderer/actions/actionRegistry.ts`
- Modify: `src/renderer/app/App.tsx`
- Modify: `src/renderer/components/shell/Titlebar.tsx`
- Modify: `src/renderer/components/shell/StudioShell.tsx`
- Modify: `src/renderer/features/composer/StageComposer.tsx`
- Modify: `src/renderer/features/composer/StageHeader.tsx`
- Modify: `src/renderer/features/composer/AdvancedPresenceDrawer.tsx`
- Modify: `src/renderer/components/stub-history-controls.tsx`
- Modify: `src/renderer/features/preview/DiscordLivePreview.tsx`
- Modify: `src/renderer/features/hud/DetectionControlBar.tsx`
- Test: `tests/onboarding-tour.test.ts`

**Interfaces:**
- Produces: `TOUR_STEPS` (`id`, `title`, `targetSelector`, `requiredWorkspace`, `prerequisites[]`, `stepsToUse[]`, `tip`, `learnTab?`).
- Produces: `useShellStore` adds `isTourOpen`, `tourStepIndex`, `hasDismissedWelcomeBanner`, `startTour(stepIndex?)`, `closeTour()`, `setTourStepIndex(idx)`, `dismissWelcomeBanner()`.

- [ ] **Step 1: Write failing test `tests/onboarding-tour.test.ts` verifying every tour step has non-empty prerequisites, usage steps, valid targetSelector, and covers Sidebar Dots, Live Preview, Stage Composer, Stub & Bridge, Advanced RPC, Flow Timeline, Detection HUD, Command Palette, and Learning Center**
- [ ] **Step 2: Run `pnpm test tests/onboarding-tour.test.ts` to confirm failure**
- [ ] **Step 3: Add `data-tour` attributes, implement `tourSteps.ts` + `OnboardingTour.tsx` spotlight overlay + Titlebar `"Tour"` button + non-blocking dismissible welcome strip in `StageComposer.tsx` + `ui.startTour` action**
- [ ] **Step 4: Run `pnpm run audit:safety; pnpm typecheck; pnpm test tests/onboarding-tour.test.ts; pnpm build` to verify PASS**
- [ ] **Step 5: Commit locally (`git commit`)**

---

### Task 4: Author Complete Markdown Learning Guide & Offline Interactive HTML Manual

**Files:**
- Create: `docs/learning-guide/README.md`
- Create: `docs/learning-guide/01-user-guide-and-features.md`
- Create: `docs/learning-guide/02-under-the-hood-architecture.md`
- Create: `docs/learning-guide/03-complete-function-reference.md`
- Create: `docs/learning-guide/04-sources-and-discord-maintenance-guide.md`
- Create: `docs/learning-guide/presence-studio-interactive-guide.html`

- [ ] **Step 1: Author `README.md` and `01-user-guide-and-features.md` covering every UI control, dot color, Bridge/Stub/Flow/Advanced RPC, Wizards, Mini-Mode, and keyboard shortcuts in plain English**
- [ ] **Step 2: Author `02-under-the-hood-architecture.md` explaining Electron sandbox/IPC, raw Discord named-pipe binary framing, 7-Level Arbitrator, Clusters A/B/C/D, V4 C1–C6 Fusion + Prestige Gate, Rust Sidecar, Bridge/Stub internals, and safety invariants**
- [ ] **Step 3: Author `03-complete-function-reference.md` indexing every file, class, and exported function across `src/`, `electron/`, `sidecar/`, and `scripts/`**
- [ ] **Step 4: Author `04-sources-and-discord-maintenance-guide.md` detailing every specification/endpoint/reverse-engineering source and an exact "What If Discord Changes X?" update & verification playbook**
- [ ] **Step 5: Build self-contained offline interactive HTML handbook `presence-studio-interactive-guide.html` (zero external CDNs, safe DOM creation without `innerHTML`)**
- [ ] **Step 6: Run `pnpm run release:verify:v4` (except restore/avoid accidental dossier timestamp churn if unintended) and verify all tests + build pass, then commit locally (`git commit`)**
