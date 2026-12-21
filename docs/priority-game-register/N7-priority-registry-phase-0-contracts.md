# N7 — Phase 0: Shared Contracts, Settings Schema & Diagnostic Types

**Scope:** Shared foundation for **Track A (Activity Priority)** and **Track B (Settings → Registered Games Persistence)**.  
**Runtime Impact:** Zero behavior change to active IPC, Engine A, or Engine B loops. This phase only introduces strict TypeScript/Zod contracts, safe config defaults, Live Signal Inspector payload types, and unit tests.

---

## 1. Non-Negotiable Safety & Engineering Invariants

Every edit in this phase must obey:
1. **`pnpm` ONLY:** Never run `npm` or `npx` (use `pnpm` / `pnpm dlx`).
2. **Strict TypeScript & Module Size:** `strict: true`, zero `any`, every created/edited module `< 300 LOC`.
3. **Zero Game/Account Intrusion:** No `OpenProcess`/`ReadProcessMemory`, no Discord token reads, no `QuestsStore` interaction.
4. **Zero-Regression Rule:** Never weaken or remove existing Vitest assertions. All existing settings files without the new `priorityRegistry` key must continue loading cleanly with defaults.

---

## 2. Files to Create / Update

| Action | Path | Purpose |
|---|---|---|
| **Create** | `src/native-engine/priority-registry-types.ts` | Zod schemas, defaults, normalization helpers, and diagnostic contracts (~185 LOC) |
| **Update** | Existing app config / settings schema (e.g., `src/shared/settings-schema.ts` or `library-store.ts` config block) | Attach optional `priorityRegistry` block defaulting to `DEFAULT_PRIORITY_REGISTRY_CONFIG` |
| **Update** | Existing Studio IPC / Live Signal Inspector event union | Register `bridge:store_hook_status` and `bridge:registered_games_result` diagnostic events |
| **Create** | `src/native-engine/__tests__/priority-registry-types.test.ts` | Unit tests covering defaults, sanitization, bounds, and diagnostic schemas |

---

## 3. Implementation: `src/native-engine/priority-registry-types.ts`

Create `src/native-engine/priority-registry-types.ts` with the exact contents below:

```ts
import { z } from 'zod';

/**
 * Controls how emulated activities rank against other local activities
 * (e.g., Spotify, VS Code, Freebuff, or background games).
 */
export const ActivityPriorityModeSchema = z.enum([
  'merged',       // Default: unify PID/AppID without reordering other Discord activities
  'top_priority', // Engine B: hoist emulated activity to index 0 across Discord stores
  'exclusive',    // Engine B: hide competing non-custom activities while emulating
]);
export type ActivityPriorityMode = z.infer<typeof ActivityPriorityModeSchema>;

/**
 * Controls how emulated games are persisted into Discord's
 * Settings -> Activity Settings -> Registered Games list.
 */
export const RegisteredGamesSyncModeSchema = z.enum([
  'verified_and_override', // Detectable catalog first; RUNNING_GAME_ADD_OVERRIDE fallback for RPC-only titles
  'verified_only',         // Only persist games matched in Discord's detectable catalog
  'off',                   // Never write emulated games into Registered Games
]);
export type RegisteredGamesSyncMode = z.infer<typeof RegisteredGamesSyncModeSchema>;

export const MAX_SUPPRESSED_APPS = 32;
export const MAX_APP_NAME_LENGTH = 80;

/**
 * Sanitizes user-supplied competing app names (e.g., "Freebuff", "Visual Studio Code"):
 * trims whitespace, drops empty strings, deduplicates case-insensitively, and caps length.
 */
export const SuppressedAppListSchema = z
  .array(z.string())
  .default([])
  .transform((items) => {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const raw of items) {
      const cleaned = raw.trim().slice(0, MAX_APP_NAME_LENGTH);
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(cleaned);
      if (result.length >= MAX_SUPPRESSED_APPS) break;
    }
    return result;
  });

export const PriorityRegistryConfigSchema = z.object({
  priorityMode: ActivityPriorityModeSchema.default('merged'),
  registeredGamesSyncMode: RegisteredGamesSyncModeSchema.default('verified_and_override'),
  suppressedAppNames: SuppressedAppListSchema,
  /** Minimum stub lifetime (ms) so Discord's ~5s discord_utils scanner can register it. */
  stubMinDwellMs: z.number().int().min(5_000).max(30_000).default(8_500),
  /** Keepalive interval (ms) for refreshing Engine B lastFocused timestamp in memory. */
  priorityKeepaliveMs: z.number().int().min(10_000).max(120_000).default(30_000),
});
export type PriorityRegistryConfig = z.infer<typeof PriorityRegistryConfigSchema>;

export const DEFAULT_PRIORITY_REGISTRY_CONFIG: Readonly<PriorityRegistryConfig> =
  PriorityRegistryConfigSchema.parse({});

/**
 * Safely parses persisted or partial user settings without throwing on
 * missing fields or legacy config files.
 */
export function parsePriorityRegistryConfig(raw: unknown): PriorityRegistryConfig {
  const parsed = PriorityRegistryConfigSchema.safeParse(raw ?? {});
  if (parsed.success) {
    return parsed.data;
  }
  return { ...DEFAULT_PRIORITY_REGISTRY_CONFIG, suppressedAppNames: [] };
}

/* -------------------------------------------------------------------------- */
/* Detectable Catalog & Canonical RunningGame Payloads (Phases 1, 2, 4)       */
/* -------------------------------------------------------------------------- */

export const DetectableExecutableSchema = z.object({
  os: z.string().min(1),
  name: z.string().min(1),
  is_launcher: z.boolean().optional().default(false),
  arguments: z.string().optional(),
});
export type DetectableExecutable = z.infer<typeof DetectableExecutableSchema>;

export const DetectableApplicationSchema = z.object({
  id: z.string().regex(/^\d{17,20}$/, 'Invalid Discord snowflake ID'),
  name: z.string().min(1),
  executables: z.array(DetectableExecutableSchema).optional().default([]),
});
export type DetectableApplication = z.infer<typeof DetectableApplicationSchema>;

export const ResolvedDetectableEntrySchema = z.object({
  appId: z.string().regex(/^\d{17,20}$/),
  canonicalName: z.string().min(1),
  /** Lowercase forward-slash relative path, e.g. "win64/cs2.exe". */
  relPath: z.string().min(1),
  exeName: z.string().min(1),
  arguments: z.array(z.string()).default([]),
  verified: z.boolean(),
});
export type ResolvedDetectableEntry = z.infer<typeof ResolvedDetectableEntrySchema>;

/**
 * Full shape required by Discord's RunningGameStore RUNNING_GAMES_CHANGE reducer
 * so the game persists into Settings -> Registered Games (gamesSeen).
 */
export const CanonicalRunningGameSchema = z.object({
  id: z.string().regex(/^\d{17,20}$/),
  name: z.string().min(1),
  exeName: z.string().min(1),
  exePath: z
    .string()
    .min(1)
    .refine(
      (p) => p === p.toLowerCase() && !p.includes('\\'),
      'exePath must be lowercase with forward slashes',
    ),
  cmdLine: z.string().min(1),
  processName: z.string().min(1),
  pid: z.number().int().positive(),
  pidPath: z.array(z.number().int().positive()).min(1),
  hidden: z.literal(false),
  isLauncher: z.literal(false),
  elevated: z.boolean(),
  sandboxed: z.boolean(),
  start: z.number().int().positive(),
  lastFocused: z.number().int().positive(),
  verified: z.boolean(),
});
export type CanonicalRunningGame = z.infer<typeof CanonicalRunningGameSchema>;

/* -------------------------------------------------------------------------- */
/* Live Signal Inspector Diagnostics (Phases 3, 4, 5, 6)                      */
/* -------------------------------------------------------------------------- */

export const DiscordStoreHookKeySchema = z.enum([
  'LocalActivityStore.getActivities',
  'LocalActivityStore.getPrimaryActivity',
  'SelfPresenceStore.getActivities',
  'PresenceStore.getActivities',
  'RunningGameStore',
]);
export type DiscordStoreHookKey = z.infer<typeof DiscordStoreHookKeySchema>;

export const BridgeStoreHookStatusSchema = z.object({
  connected: z.boolean(),
  hookedStores: z.array(DiscordStoreHookKeySchema),
  missingStores: z.array(DiscordStoreHookKeySchema),
  priorityMode: ActivityPriorityModeSchema,
  updatedAtMs: z.number().int().nonnegative(),
});
export type BridgeStoreHookStatus = z.infer<typeof BridgeStoreHookStatusSchema>;

export const RegisteredGamesSyncStatusSchema = z.enum([
  'persisted_verified',
  'persisted_override',
  'pending_poll',
  'skipped_off',
  'skipped_verified_only',
  'failed',
]);
export type RegisteredGamesSyncStatus = z.infer<typeof RegisteredGamesSyncStatusSchema>;

export const RegisteredGamesSyncResultSchema = z.object({
  appId: z.string().regex(/^\d{17,20}$/),
  gameName: z.string().min(1),
  engine: z.enum(['engine-a', 'engine-b', 'ipc-only']),
  status: RegisteredGamesSyncStatusSchema,
  exePath: z.string().min(1).optional(),
  verified: z.boolean(),
  timestampMs: z.number().int().nonnegative(),
  reason: z.string().max(240).optional(),
});
export type RegisteredGamesSyncResult = z.infer<typeof RegisteredGamesSyncResultSchema>;

export const ActivePidSourceSchema = z.enum(['engine-b', 'engine-a', 'electron']);
export type ActivePidSource = z.infer<typeof ActivePidSourceSchema>;

export const PriorityRegistryDiagnosticsSchema = z.object({
  activePidSource: ActivePidSourceSchema,
  activePid: z.number().int().positive().nullable(),
  storeHooks: BridgeStoreHookStatusSchema.nullable(),
  lastRegisteredGamesSync: RegisteredGamesSyncResultSchema.nullable(),
});
export type PriorityRegistryDiagnostics = z.infer<typeof PriorityRegistryDiagnosticsSchema>;
```

---

## 4. Minimal Wiring Into Existing Config & Inspector Types

Keep these edits strictly additive so no existing tests or persisted files break:

1. **App Settings Schema:**
   - Import `PriorityRegistryConfigSchema` and `DEFAULT_PRIORITY_REGISTRY_CONFIG`.
   - Add an optional property to your root persisted settings object:
     ```ts
     priorityRegistry: PriorityRegistryConfigSchema.default(
       DEFAULT_PRIORITY_REGISTRY_CONFIG,
     ),
     ```
2. **Live Signal Inspector / Diagnostic Events:**
   - Export two structured event shapes on your existing diagnostics union (no renderer UI changes yet—Phase 6 renders them):
     ```ts
     export type PriorityRegistryDiagnosticEvent =
       | { type: 'bridge:store_hook_status'; payload: BridgeStoreHookStatus }
       | { type: 'bridge:registered_games_result'; payload: RegisteredGamesSyncResult };
     ```

---

## 5. Unit Tests: `src/native-engine/__tests__/priority-registry-types.test.ts`

Create `src/native-engine/__tests__/priority-registry-types.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  BridgeStoreHookStatusSchema,
  CanonicalRunningGameSchema,
  DEFAULT_PRIORITY_REGISTRY_CONFIG,
  MAX_SUPPRESSED_APPS,
  PriorityRegistryConfigSchema,
  RegisteredGamesSyncResultSchema,
  parsePriorityRegistryConfig,
} from '../priority-registry-types';

describe('priority-registry-types', () => {
  it('provides safe defaults for missing or empty config', () => {
    expect(parsePriorityRegistryConfig(undefined)).toEqual(
      DEFAULT_PRIORITY_REGISTRY_CONFIG,
    );
    expect(parsePriorityRegistryConfig({})).toEqual({
      priorityMode: 'merged',
      registeredGamesSyncMode: 'verified_and_override',
      suppressedAppNames: [],
      stubMinDwellMs: 8_500,
      priorityKeepaliveMs: 30_000,
    });
  });

  it('sanitizes, deduplicates case-insensitively, and caps suppressedAppNames', () => {
    const parsed = PriorityRegistryConfigSchema.parse({
      priorityMode: 'top_priority',
      suppressedAppNames: [
        '  Freebuff  ',
        '',
        '   ',
        'freebuff',
        'Visual Studio Code',
        'VISUAL STUDIO CODE',
      ],
    });

    expect(parsed.priorityMode).toBe('top_priority');
    expect(parsed.suppressedAppNames).toEqual(['Freebuff', 'Visual Studio Code']);

    const many = Array.from({ length: MAX_SUPPRESSED_APPS + 10 }, (_, i) => `App ${i}`);
    const capped = PriorityRegistryConfigSchema.parse({ suppressedAppNames: many });
    expect(capped.suppressedAppNames).toHaveLength(MAX_SUPPRESSED_APPS);
  });

  it('falls back to defaults on invalid enum or out-of-range timing values', () => {
    const invalid = parsePriorityRegistryConfig({
      priorityMode: 'invalid_mode',
      stubMinDwellMs: 500,
    });
    expect(invalid).toEqual(DEFAULT_PRIORITY_REGISTRY_CONFIG);
  });

  it('enforces CanonicalRunningGame invariants for Discord gamesSeen ingestion', () => {
    const valid = CanonicalRunningGameSchema.safeParse({
      id: '356875221078245376',
      name: 'VALORANT',
      exeName: 'valorant-win64-shipping.exe',
      exePath: 'c:/games/356875221078245376/shooter/binaries/win64/valorant-win64-shipping.exe',
      cmdLine: '"c:\\games\\356875221078245376\\shooter\\binaries\\win64\\valorant-win64-shipping.exe"',
      processName: 'VALORANT',
      pid: 912345,
      pidPath: [912345],
      hidden: false,
      isLauncher: false,
      elevated: false,
      sandboxed: false,
      start: 1766200000000,
      lastFocused: 1766200000,
      verified: true,
    });
    expect(valid.success).toBe(true);

    // Reject Windows backslashes or uppercase in exePath
    const badPath = CanonicalRunningGameSchema.safeParse({
      ...(valid.success ? valid.data : {}),
      exePath: 'C:\\Games\\VALORANT.exe',
    });
    expect(badPath.success).toBe(false);

    // Reject hidden: true or isLauncher: true
    const hiddenGame = CanonicalRunningGameSchema.safeParse({
      ...(valid.success ? valid.data : {}),
      hidden: true,
    });
    expect(hiddenGame.success).toBe(false);
  });

  it('validates diagnostic schemas for Live Signal Inspector', () => {
    const hookStatus = BridgeStoreHookStatusSchema.parse({
      connected: true,
      hookedStores: [
        'LocalActivityStore.getActivities',
        'LocalActivityStore.getPrimaryActivity',
        'SelfPresenceStore.getActivities',
        'PresenceStore.getActivities',
        'RunningGameStore',
      ],
      missingStores: [],
      priorityMode: 'top_priority',
      updatedAtMs: 1766200005000,
    });
    expect(hookStatus.hookedStores).toHaveLength(5);

    const syncResult = RegisteredGamesSyncResultSchema.parse({
      appId: '356875221078245376',
      gameName: 'VALORANT',
      engine: 'engine-b',
      status: 'persisted_verified',
      exePath: 'c:/games/356875221078245376/win64/valorant.exe',
      verified: true,
      timestampMs: 1766200005500,
    });
    expect(syncResult.status).toBe('persisted_verified');
  });
});
```

---

## 6. Acceptance Criteria & Mandatory Verification Gate

Phase 0 is complete only when:
- [ ] `src/native-engine/priority-registry-types.ts` is `< 300 LOC` and passes strict typechecking with zero `any`.
- [ ] Existing persisted user settings without `priorityRegistry` parse cleanly with default values.
- [ ] All new unit tests in `priority-registry-types.test.ts` pass alongside the existing test suite.
- [ ] The full verification gate passes green:

```bash
pnpm typecheck
pnpm test
pnpm run release:verify:v4
pnpm run validate:packs
pnpm build
```
