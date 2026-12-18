import { z } from 'zod';

export const HISTORY_ELIGIBLE_MS = 120_000;
export const DEFAULT_SETTLE_GAP_MS = 500;

export const DriverModeSchema = z.enum([
  'auto',
  'console_bridge',
  'win32_stub',
  'ipc_only',
]);
export type DriverMode = z.infer<typeof DriverModeSchema>;

export const ActiveEngineIdSchema = z.enum([
  'console_bridge',
  'win32_stub',
  'ipc_only',
]);
export type ActiveEngineId = z.infer<typeof ActiveEngineIdSchema>;

export const AntiCheatGuardSchema = z.enum([
  'none',
  'vanguard',
  'battleye',
  'eac',
  'faceit',
  'ace',
]);
export type AntiCheatGuard = z.infer<typeof AntiCheatGuardSchema>;

export const NativeBlockReasonSchema = z.enum([
  'REAL_GAME_RUNNING',
  'ANTICHEAT_ACTIVE',
  'ELEVATION_MISMATCH',
  'NO_NATIVE_SIGNATURE',
  'STUB_BINARY_MISSING',
  'BRIDGE_DISCONNECTED',
  'STAGING_ERROR',
]);
export type NativeBlockReason = z.infer<typeof NativeBlockReasonSchema>;

export const GameLaunchDescriptorSchema = z.object({
  packId: z.string().min(1),
  applicationId: z.string().regex(/^[0-9]{17,20}$/),
  name: z.string().min(1).max(128),
  exeName: z.string().nullable(),
  relativePath: z.string().nullable(),
  arguments: z.array(z.string()).default([]),
  steamAppId: z.string().regex(/^[0-9]+$/).nullable().default(null),
  steamInstallDir: z.string().nullable().default(null),
  antiCheatGuard: AntiCheatGuardSchema.default('none'),
});
export type GameLaunchDescriptor = z.infer<typeof GameLaunchDescriptorSchema>;

const HttpsUrlSchema = z.string().url().refine((u) => u.startsWith('https://'), {
  message: 'URL must use https://',
});

export const RpcActivityFrameSchema = z.object({
  applicationId: z.string().regex(/^[0-9]{17,20}$/),
  name: z.string().min(1).max(128).optional(),
  type: z.union([z.literal(0), z.literal(2), z.literal(3), z.literal(5)]).default(0),
  statusDisplayType: z.union([z.literal(0), z.literal(1), z.literal(2)]).default(0),
  details: z.string().max(128).optional(),
  detailsUrl: HttpsUrlSchema.optional(),
  state: z.string().max(128).optional(),
  stateUrl: HttpsUrlSchema.optional(),
  startTimestamp: z.number().int().positive().nullable().optional(),
  endTimestamp: z.number().int().positive().nullable().optional(),
  largeImage: z.string().max(256).optional(),
  largeText: z.string().max(128).optional(),
  largeUrl: HttpsUrlSchema.optional(),
  smallImage: z.string().max(256).nullable().optional(),
  smallText: z.string().max(128).optional(),
  smallUrl: HttpsUrlSchema.optional(),
  partySize: z.tuple([z.number().int().min(1), z.number().int().min(1)]).optional(),
  buttons: z.array(z.object({ label: z.string().min(1).max(32), url: HttpsUrlSchema })).max(2).optional(),
});
export type RpcActivityFrame = z.infer<typeof RpcActivityFrameSchema>;

export const DriverStatusSchema = z.object({
  engineId: ActiveEngineIdSchema,
  available: z.boolean(),
  connected: z.boolean(),
  active: z.boolean(),
  pid: z.number().int().positive().nullable(),
  stagedExePath: z.string().nullable().default(null),
  port: z.number().int().positive().nullable().default(null),
  detail: z.string().nullable().default(null),
});
export type DriverStatus = z.infer<typeof DriverStatusSchema>;

export const LifecycleStatusSchema = z.enum([
  'idle',
  'active',
  'yielded',
  'stopped',
  'error',
]);
export type LifecycleStatus = z.infer<typeof LifecycleStatusSchema>;

export const LifecycleSnapshotSchema = z.object({
  mode: DriverModeSchema,
  activeEngine: ActiveEngineIdSchema.nullable(),
  status: LifecycleStatusSchema,
  activeGame: GameLaunchDescriptorSchema.nullable(),
  pid: z.number().int().positive().nullable(),
  startedAtMs: z.number().nullable(),
  historyEligible: z.boolean(),
  blockReason: NativeBlockReasonSchema.nullable(),
  detail: z.string().nullable(),
  multiDiscordWarning: z.boolean(),
  allowSteamAcfStaging: z.boolean(),
  drivers: z.array(DriverStatusSchema).default([]),
});
export type LifecycleSnapshot = z.infer<typeof LifecycleSnapshotSchema>;
