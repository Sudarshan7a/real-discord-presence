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

export type PriorityRegistryDiagnosticEvent =
  | { type: 'bridge:store_hook_status'; payload: BridgeStoreHookStatus }
  | { type: 'bridge:registered_games_result'; payload: RegisteredGamesSyncResult };
