# Phase V3-00: Pack Schema, Registry & Composable Activity Engine

## 1. Scope & Non-Goals
- **In Scope:**
  - Define strict Zod schemas and TypeScript types for `GameActivityPack`, `ComposableActivityTemplate`, `ModifierSlot`, `SessionFlowStep`, `VisualRoiRule`, `DetectedGameState`, `DetectorPlugin`, and `PresenceArbitrationState`.
  - Implement `PackRegistry` with deterministic 3-tier resolution: **User Overrides (`%APPDATA%/<app>/packs/`) > Curated Game Packs > Universal Genre Archetypes**.
  - Implement `ActivityComposer` to render Discord IPC payloads from composable templates (`{{slot}}` interpolation), enforce `soloRequiredOptions` party locks, preserve Discord string bounds (`2..128` chars), and support `status_display_type` (`0 | 1 | 2`), clickable URLs (`details_url`, `state_url`), and external animated WebP/AVIF/GIF assets.
- **Non-Goals:** Do not implement OS process polling, log tailing, UI views, or the full 61-game JSON catalog in this phase (use 2 test fixture packs for unit verification).

## 2. Exact File Delta
- **CREATE** `src/shared/pack-schema.ts` (<260 LOC) — Zod schemas & exported TypeScript interfaces.
- **CREATE** `src/core/pack-registry.ts` (<220 LOC) — 3-tier loader, executable/gameId lookup, and genre-archetype fallback resolver.
- **CREATE** `src/core/activity-composer.ts` (<220 LOC) — Template interpolator, solo-lock guard, Discord length sanitizer, and payload builder.
- **CREATE** `tests/v3/pack-engine.test.ts` (<250 LOC) — Vitest unit tests covering schema validation, override precedence, slot interpolation, solo locks, and Discord payload bounds.

## 3. Production Data Contracts (`src/shared/pack-schema.ts`)
```ts
export type SocialValuePillar = 'Flex' | 'LFG' | 'Discovery' | 'Drama' | 'Vibe';
export type DetectionCluster = 'A_LOCAL_API' | 'B_LOG_TAIL' | 'C_WINDOW_MOD' | 'D_PASSIVE_OCR' | 'E_MANUAL_FLOW';
export type StatusDisplayType = 0 | 1 | 2; // 0 = Name, 1 = State, 2 = Details

export interface ModifierSlot {
  id: string;
  label: string;
  options: string[];
  defaultValue: string;
  allowCustomInput?: boolean;
}

export interface ComposableActivityTemplate {
  id: string;
  category: 'endgame' | 'story' | 'farming' | 'multiplayer' | 'social';
  label: string;
  detailsTemplate: string;
  stateTemplate: string;
  statusDisplayType: StatusDisplayType;
  socialPillars: SocialValuePillar[];
  slots: Record<string, ModifierSlot>;
  party?: { defaultCurrent: number; max: number; soloRequiredOptions?: string[] };
  timestampPolicy: 'session' | 'activity' | 'countdown';
  assets: { largeImage: string; largeText?: string; smallImage?: string; smallText?: string };
  urls?: { detailsUrl?: string; stateUrl?: string };
}

export interface SessionFlowStep {
  activityId: string;
  slotOverrides: Record<string, string>;
  durationMinutesRange: [number, number];
}

export interface VisualRoiRule {
  id: string;
  targetActivityId: string;
  layoutAnchor: 'screen-edge' | 'virtual-16x9';
  rectNormalized: { x: number; y: number; w: number; h: number };
  anchorDHashHex?: string;
  maxHammingDistance?: number;
  ocrLocalePatterns: Record<string, string[]>;
  slotExtractors?: Record<string, string>;
}

export interface GameActivityPack {
  packVersion: string;
  gameId: string;
  title: string;
  aliases: { cn?: string[]; jp?: string[]; kr?: string[]; short?: string[] };
  discordAppId: string;
  executables: string[];
  nativeRpcPolicy: { hasNativeRpc: boolean; defaultYieldToNative: boolean; missingFields: string[] };
  antiCheat: { name: string; kernelLevel: boolean; warnings: string[] };
  primaryCluster: DetectionCluster;
  activities: ComposableActivityTemplate[];
  sessionFlows: Array<{ id: string; name: string; steps: SessionFlowStep[] }>;
  detectorConfig?: {
    localApi?: { protocol: 'http' | 'https' | 'udp'; host: string; port: number; path?: string };
    logTail?: { pathPatterns: string[]; lineRules: Array<{ regex: string; activityId: string; slots?: Record<string, number> }> };
    visualSidecar?: { pollIntervalMs: number; confirmTicks: number; roiRules: VisualRoiRule[] };
  };
}
```

## 4. Key Implementation Rules & Edge Cases
- **Slot Interpolation:** Replace `{{slotId}}` with user/detector value -> `slot.defaultValue` -> empty string. Collapse double separators (e.g. `· ·`) and trim whitespace.
- **Discord Length Guards:** Clamp `details` and `state` to `<= 128` characters (ellipsis truncation at 125 + `...`). If a rendered non-empty string is `< 2` chars, pad or omit to prevent Discord IPC `SET_ACTIVITY` rejection.
- **Solo-Lock Enforcement:** If any active slot value is included in `party.soloRequiredOptions` (e.g., Genshin *Stygian Onslaught* `Fearless V` or `Dire VI`), force party size to `undefined` (or `{ current: 1, max: 1 }` hidden from LFG) and expose `soloLocked: true` in the composed metadata.
- **Invalid User Packs:** Malformed JSON in `%APPDATA%` must log a structured warning and fall back cleanly to the curated pack without crashing startup.

## 5. Security & Anti-Cheat Invariants
- Validate all `detailsUrl`, `stateUrl`, and external asset URLs to allow strictly `https://` schemes (reject `javascript:`, `file://`, or local IPC URIs).

## 6. Verification Gate
```bash
pnpm typecheck && pnpm test tests/v3/pack-engine.test.ts
```
