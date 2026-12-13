# Phase V3-08: Activity Stage Composer, Dual Library View & Dual Live Preview

## 1. Scope & Non-Goals
- **In Scope:**
  - Build the core V3 UI on top of `docs/v2/design-system-and-ux.md` using `motion`, `@formkit/auto-animate`, and `lucide`.
  - **Activity Stage Composer:** Category Tabs (`Endgame`, `Story`, `Farming`, `Multiplayer`, `Social`) -> Activity Cards (with Social Value Pillar tags: `Flex`, `LFG`, `Discovery`, `Drama`, `Vibe`) -> Animated Modifier Pills + Party Counter with automatic **Solo-Lock** state when `soloRequiredOptions` match.
  - **Dual Library View:** Instant toggle between **Cover-Art Launcher Grid** (filterable by Genre, Detection Cluster, and Social Value Pillar) and **Compact Sidebar Rail**.
  - **Upgraded Dual Live Preview:** Side-by-side / stacked preview of (1) the full **Discord Profile Card** (1024px artwork, small badge cutout, animated WebP/AVIF/GIF, clickable URL indicators, custom buttons) and (2) the **Compact Server Member-List Row** accurately reflecting `status_display_type` (`0 = Name`, `1 = State`, `2 = Details`).
- **Non-Goals:** Do not implement Session Flow Timeline drag/jitter (Phase V3-09) or Companion Mini-Mode (Phase V3-10).

## 2. Exact File Delta
- **CREATE** `src/renderer/components/activity-stage-composer.ts` (<280 LOC)
- **CREATE** `src/renderer/components/dual-library-view.ts` (<260 LOC)
- **CREATE** `src/renderer/components/dual-live-preview.ts` (<250 LOC)
- **MODIFY** `src/renderer/styles/tokens.css` — Add Social Value Pillar badge tokens and responsive grid breakpoints.
- **MODIFY** `src/renderer/app.ts` — Mount V3 composer, library switcher, and dual preview wired to typed IPC.

## 3. UX & Performance Standards
- All DOM rendering uses safe element construction (`textContent`, never raw `innerHTML` on pack strings).
- Smooth 60fps spring transitions on tab switches (`stiffness: 420, damping: 32`) and `@formkit/auto-animate` on modifier pill groups.
- Display a subtle tooltip on Solo-Locked party controls explaining *why* party count is locked (e.g., *"Stygian Onslaught Dire VI requires Solo for rewards"*).

## 4. Verification Gate
```bash
pnpm typecheck && pnpm build && pnpm start
```
*(Verify zero console errors, zero horizontal overflow at `1100x720`, smooth Grid <-> Sidebar switching, and accurate `status_display_type` 0/1/2 preview updates.)*
