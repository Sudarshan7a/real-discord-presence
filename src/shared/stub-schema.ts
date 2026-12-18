import { z } from 'zod';

export const DetectableExecutableSchema = z.object({
  name: z.string(),
  os: z.string(),
  is_launcher: z.boolean().optional().default(false),
  arguments: z.string().nullable().optional(),
});
export type DetectableExecutable = z.infer<typeof DetectableExecutableSchema>;

export const StubCompatibilityTierSchema = z.enum([
  'tier1_direct',
  'tier2_path_or_args',
  'tier4_ipc_only',
  'tier5_anticheat_guarded',
]);
export type StubCompatibilityTier = z.infer<typeof StubCompatibilityTierSchema>;

export const StubConfigSchema = z.object({
  enabled: z.boolean().default(false),
  overrideExecutableName: z.string().optional(),
  createHiddenWindow: z.boolean().default(false),
});
export type StubConfig = z.infer<typeof StubConfigSchema>;

export const StubBlockReasonSchema = z.enum([
  'NO_WIN32_EXECUTABLE',
  'REAL_GAME_RUNNING',
  'ELEVATION_MISMATCH',
  'ANTICHEAT_ACTIVE',
  'STUB_BINARY_MISSING',
  'STAGING_ERROR',
]);
export type StubBlockReason = z.infer<typeof StubBlockReasonSchema>;

export const StubRuntimeStateSchema = z.object({
  enabled: z.boolean().default(false),
  active: z.boolean(),
  appId: z.string().nullable(),
  pid: z.number().int().positive().nullable(),
  stagedExePath: z.string().nullable(),
  startedAtMs: z.number().nullable(),
  historyEligible: z.boolean(),
  tier: StubCompatibilityTierSchema,
  blockReason: z.string().nullable(),
  multiDiscordClientWarning: z.boolean(),
  availableExecutables: z.array(z.string()).default([]),
  selectedExecutable: z.string().nullable().default(null),
});
export type StubRuntimeState = z.infer<typeof StubRuntimeStateSchema>;

export interface ResolvedStubExecutable {
  tier: StubCompatibilityTier;
  relativePath: string | null;
  parsedArgs: string[];
  candidates: Array<{ relativePath: string; parsedArgs: string[]; hasSubdirs: boolean }>;
  guardedAntiCheatServices: string[];
}
