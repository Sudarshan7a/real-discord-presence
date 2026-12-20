import { z } from 'zod';

export const ChannelIdSchema = z.enum(['C1', 'C2', 'C3', 'C4', 'C5', 'C6']);
export type ChannelId = z.infer<typeof ChannelIdSchema>;

export const DossierCategorySchema = z.enum([
  'flagship',
  'competitive',
  'arpg_extraction',
  'mmo_sim_indie',
]);
export type DossierCategory = z.infer<typeof DossierCategorySchema>;

export const PrestigeThresholdSchema = z.object({
  id: z.string().min(1),
  minRankTier: z.string().optional(),
  minNumericMetric: z.number().optional(),
  requiredFlags: z.array(z.string()).default([]),
  suppressBelowThreshold: z.boolean().default(true),
  label: z.string().max(64),
});
export type PrestigeThreshold = z.infer<typeof PrestigeThresholdSchema>;

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

export const C6_ALLOWED_HOSTS = new Set([
  'open.faceit.com',
  'api.opendota.com',
  'api.chess.com',
  'lichess.org',
  'osu.ppy.sh',
  'api.steampowered.com',
  'raider.io',
  'enka.network',
  'akasha.cv',
  'aoe4world.com',
  'www.bungie.net',
]);

export function isLoopbackUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (u.protocol === 'http:' || u.protocol === 'https:') && LOOPBACK_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

export function isAllowedC6Url(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && C6_ALLOWED_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

function collectUrls(obj: unknown, acc: string[] = []): string[] {
  if (typeof obj === 'string') {
    if (/^https?:\/\//i.test(obj.trim())) acc.push(obj.trim());
    return acc;
  }
  if (Array.isArray(obj)) {
    for (const item of obj) collectUrls(item, acc);
    return acc;
  }
  if (obj && typeof obj === 'object') {
    for (const val of Object.values(obj)) collectUrls(val, acc);
  }
  return acc;
}

export const C1OfficialShmAllowlist = [
  'Local\\IRSDKMemMapFileName',
  'MumbleLink',
  'acpmf_physics',
  'acpmf_graphics',
  'acpmf_static',
] as const;

export const DossierReplayCaseSchema = z.object({
  id: z.string().min(1),
  expectedPrestige: z.boolean(),
  expectedDetailsContains: z.string().optional(),
  expectedStateContains: z.string().optional(),
  signals: z.array(
    z.object({
      channel: ChannelIdSchema,
      tsOffsetMs: z.number().nonnegative().default(0),
      fields: z.record(z.string(), z.unknown()),
    })
  ).min(1),
});
export type DossierReplayCase = z.infer<typeof DossierReplayCaseSchema>;

export const GameDossierSchema = z
  .object({
    schemaVersion: z.literal(4),
    packId: z.string().regex(/^[a-z0-9-]+$/),
    appId: z.string().regex(/^[0-9]{17,20}$/),
    title: z.string().min(1).max(80),
    category: DossierCategorySchema,
    processNames: z.array(z.string().min(1)).min(1),
    channels: z.array(ChannelIdSchema).min(1),
    prestigeGates: z.array(PrestigeThresholdSchema).default([]),
    soloLocked: z.boolean().default(false),
    reaNotes: z.string().optional(),
    templates: z
      .object({
        details: z.string().min(1).max(256),
        state: z.string().min(1).max(256),
        activityType: z.union([z.literal(0), z.literal(2), z.literal(3), z.literal(5)]).optional(),
        statusDisplayType: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
        detailsUrl: z.string().max(256).optional(),
        stateUrl: z.string().max(256).optional(),
        largeImage: z.string().max(300).optional(),
        largeImageText: z.string().max(128).optional(),
        largeUrl: z.string().max(256).optional(),
        smallImage: z.string().max(300).optional(),
        smallUrl: z.string().max(256).optional(),
      })
      .optional(),
    hardBossMatchers: z.array(z.string().min(1).max(64)).optional(),
    c1: z.record(z.string(), z.unknown()).optional(),
    c2: z.record(z.string(), z.unknown()).optional(),
    c3: z.record(z.string(), z.unknown()).optional(),
    c4: z.record(z.string(), z.unknown()).optional(),
    c5: z.record(z.string(), z.unknown()).optional(),
    c6: z.record(z.string(), z.unknown()).optional(),
    replays: z.array(DossierReplayCaseSchema).optional(),
  })
  .superRefine((dossier, ctx) => {
    if (dossier.c1) {
      const urls = collectUrls(dossier.c1);
      for (const u of urls) {
        if (!isLoopbackUrl(u)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['c1'],
            message: `C1 URL must be loopback (127.0.0.1/localhost): ${u}`,
          });
        }
      }
      const bindHost = dossier.c1['bindHost'];
      if (typeof bindHost === 'string' && !LOOPBACK_HOSTS.has(bindHost)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['c1', 'bindHost'],
          message: `C1 bindHost must be loopback (127.0.0.1/localhost), got: ${bindHost}`,
        });
      }
      const shmName = dossier.c1['shmName'];
      if (
        typeof shmName === 'string' &&
        !(C1OfficialShmAllowlist as readonly string[]).includes(shmName)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['c1', 'shmName'],
          message: `C1 shmName is not in C1OfficialShmAllowlist: ${shmName}`,
        });
      }
    }

    if (dossier.c6) {
      const urls = collectUrls(dossier.c6);
      for (const u of urls) {
        if (!isAllowedC6Url(u)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['c6'],
            message: `C6 URL must use HTTPS on allowlisted public host: ${u}`,
          });
        }
      }
    }
  });
export type GameDossier = z.infer<typeof GameDossierSchema>;

export const CompiledCatalogSchema = z.object({
  schemaVersion: z.literal(4),
  compiledAt: z.string().min(1),
  totalDossiers: z.number().int().nonnegative(),
  dossiers: z.array(GameDossierSchema),
});
export type CompiledCatalog = z.infer<typeof CompiledCatalogSchema>;
