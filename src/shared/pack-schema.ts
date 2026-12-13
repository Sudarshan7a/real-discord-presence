import { z } from 'zod';

export type SocialValuePillar = 'Flex' | 'LFG' | 'Discovery' | 'Drama' | 'Vibe';
export type DetectionCluster =
  | 'A_LOCAL_API'
  | 'B_LOG_TAIL'
  | 'C_WINDOW_MOD'
  | 'D_PASSIVE_OCR'
  | 'E_MANUAL_FLOW';
export type StatusDisplayType = 0 | 1 | 2;
export type PriorityLevel =
  | 'MANUAL_LOCK'
  | 'NATIVE_YIELD'
  | 'DETECTOR_TIER_A'
  | 'DETECTOR_TIER_B'
  | 'DETECTOR_TIER_C'
  | 'DETECTOR_TIER_D'
  | 'SESSION_FLOW_FALLBACK';

const ASSET_KEY_RE = /^[a-zA-Z0-9_-]{1,256}$/;

export function isStrictHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidAssetRef(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 256) return false;
  if (trimmed.includes('://') || trimmed.includes(':')) {
    return isStrictHttpsUrl(trimmed);
  }
  return ASSET_KEY_RE.test(trimmed);
}

export const HttpsUrlSchema = z
  .string()
  .min(1)
  .max(512)
  .refine(isStrictHttpsUrl, { message: 'URL must use a strict https:// scheme' });

export const AssetRefSchema = z
  .string()
  .min(1)
  .max(256)
  .refine(isValidAssetRef, {
    message: 'Asset must be a valid portal key or https:// URL',
  });

export const SocialValuePillarSchema = z.enum(['Flex', 'LFG', 'Discovery', 'Drama', 'Vibe']);
export const DetectionClusterSchema = z.enum([
  'A_LOCAL_API',
  'B_LOG_TAIL',
  'C_WINDOW_MOD',
  'D_PASSIVE_OCR',
  'E_MANUAL_FLOW',
]);
export const StatusDisplayTypeSchema = z.union([z.literal(0), z.literal(1), z.literal(2)]);

export const ModifierSlotSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(60),
  options: z.array(z.string().min(1)).min(1),
  defaultValue: z.string(),
  allowCustomInput: z.boolean().optional(),
});
export type ModifierSlot = z.infer<typeof ModifierSlotSchema>;

export const ComposableActivityTemplateSchema = z.object({
  id: z.string().min(1),
  category: z.enum(['endgame', 'story', 'farming', 'multiplayer', 'social']),
  label: z.string().min(1).max(64),
  detailsTemplate: z.string().max(256),
  stateTemplate: z.string().max(256),
  statusDisplayType: StatusDisplayTypeSchema,
  socialPillars: z.array(SocialValuePillarSchema).min(1),
  slots: z.record(z.string(), ModifierSlotSchema),
  party: z
    .object({
      defaultCurrent: z.number().int().min(1),
      max: z.number().int().min(1),
      soloRequiredOptions: z.array(z.string()).optional(),
    })
    .optional(),
  timestampPolicy: z.enum(['session', 'activity', 'countdown']),
  assets: z.object({
    largeImage: AssetRefSchema,
    largeText: z.string().max(128).optional(),
    smallImage: AssetRefSchema.optional(),
    smallText: z.string().max(128).optional(),
  }),
  urls: z
    .object({
      detailsUrl: HttpsUrlSchema.optional(),
      stateUrl: HttpsUrlSchema.optional(),
    })
    .optional(),
});
export type ComposableActivityTemplate = z.infer<typeof ComposableActivityTemplateSchema>;

export const SessionFlowStepSchema = z.object({
  activityId: z.string().min(1),
  slotOverrides: z.record(z.string(), z.string()),
  durationMinutesRange: z.tuple([z.number().min(1), z.number().min(1)]),
});
export type SessionFlowStep = z.infer<typeof SessionFlowStepSchema>;

export const VisualRoiRuleSchema = z.object({
  id: z.string().min(1),
  targetActivityId: z.string().min(1),
  layoutAnchor: z.enum(['screen-edge', 'virtual-16x9']),
  rectNormalized: z.object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    w: z.number().gt(0).max(1),
    h: z.number().gt(0).max(1),
  }),
  anchorDHashHex: z.string().optional(),
  maxHammingDistance: z.number().int().min(0).max(64).optional(),
  ocrLocalePatterns: z.record(z.string(), z.array(z.string())),
  slotExtractors: z.record(z.string(), z.string()).optional(),
});
export type VisualRoiRule = z.infer<typeof VisualRoiRuleSchema>;

export const GameActivityPackSchema = z.object({
  packVersion: z.string().min(1),
  gameId: z.string().min(1).regex(/^[a-z0-9-]+$/),
  title: z.string().min(1).max(100),
  aliases: z.object({
    cn: z.array(z.string()).optional(),
    jp: z.array(z.string()).optional(),
    kr: z.array(z.string()).optional(),
    short: z.array(z.string()).optional(),
  }),
  discordAppId: z.string().regex(/^\d{17,20}$/),
  executables: z.array(z.string().min(1)),
  genre: z.string().min(1).optional(),
  nativeRpcPolicy: z.object({
    hasNativeRpc: z.boolean(),
    defaultYieldToNative: z.boolean(),
    missingFields: z.array(z.string()),
  }),
  antiCheat: z.object({
    name: z.string().min(1),
    kernelLevel: z.boolean(),
    warnings: z.array(z.string()),
  }),
  primaryCluster: DetectionClusterSchema,
  activities: z.array(ComposableActivityTemplateSchema).min(1),
  sessionFlows: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      steps: z.array(SessionFlowStepSchema).min(1),
    })
  ),
  detectorConfig: z
    .object({
      localApi: z
        .object({
          protocol: z.enum(['http', 'https', 'udp']),
          host: z.string().min(1),
          port: z.number().int().min(1).max(65535),
          path: z.string().optional(),
        })
        .optional(),
      logTail: z
        .object({
          pathPatterns: z.array(z.string().min(1)).min(1),
          lineRules: z.array(
            z.object({
              regex: z.string().min(1),
              activityId: z.string().min(1),
              slots: z.record(z.string(), z.number().int().min(0)).optional(),
            })
          ),
        })
        .optional(),
      windowMod: z
        .object({
          titlePatterns: z
            .array(
              z.object({
                regex: z.string().min(1),
                activityId: z.string().min(1),
                slots: z.record(z.string(), z.number().int().min(0)).optional(),
              })
            )
            .optional(),
          bridgeFilePatterns: z.array(z.string().min(1)).optional(),
        })
        .optional(),
      visualSidecar: z
        .object({
          pollIntervalMs: z.number().int().min(250).max(60000),
          confirmTicks: z.number().int().min(1).max(10),
          roiRules: z.array(VisualRoiRuleSchema),
        })
        .optional(),
    })
    .optional(),
});
export type GameActivityPack = z.infer<typeof GameActivityPackSchema>;

export interface DetectedGameState {
  gameId: string;
  cluster: DetectionCluster;
  priority: PriorityLevel;
  activityId: string;
  slots: Record<string, string>;
  confidence: number;
  detectedAt: number;
  sourceLabel: string;
  inGameTimestampStart?: number;
  inGameTimestampEnd?: number;
}

export interface DetectorPlugin {
  readonly id: string;
  readonly cluster: DetectionCluster;
  readonly gameIds: string[];
  poll(pack: GameActivityPack, context?: { windowTitle?: string }): Promise<DetectedGameState | null>;
  dispose?(): Promise<void> | void;
}

export interface PresenceArbitrationState {
  activeGameId: string | null;
  activePriority: PriorityLevel;
  manualLocked: boolean;
  yieldingToNative: boolean;
  graceExpiresAt: number | null;
  pendingCoalesceUntil: number | null;
  currentState: DetectedGameState | null;
  lastPublishedAt: number | null;
}
