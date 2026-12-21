import { z } from 'zod';
import {
  DEFAULT_PRIORITY_REGISTRY_CONFIG,
  PriorityRegistryConfigSchema,
} from '../native-engine/priority-registry-types';

const ActivityTypeSchema = z.union([z.literal(0), z.literal(2), z.literal(3), z.literal(5)]);
const StatusDisplayTypeSchema = z.union([z.literal(0), z.literal(1), z.literal(2)]);
const OptionalUrlSchema = z.string().url().max(512).optional().or(z.literal('').transform(() => undefined));

export const ActivityPresetSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(40),
  activityType: ActivityTypeSchema.optional(),
  statusDisplayType: StatusDisplayTypeSchema.optional(),
  details: z.string().max(128).default(''),
  detailsUrl: OptionalUrlSchema,
  state: z.string().max(128).default(''),
  stateUrl: OptionalUrlSchema,
  largeImageOverride: z.string().max(300).optional(),
  largeText: z.string().max(128).optional(),
  largeUrl: OptionalUrlSchema,
  smallImage: z.string().max(300).optional(),
  smallText: z.string().max(128).optional(),
  smallUrl: OptionalUrlSchema,
  partySize: z.tuple([z.number().int().min(1), z.number().int().min(1)]).optional(),
  durationMinutes: z.number().int().min(1).max(180).optional(),
});

export const PresenceButtonSchema = z.object({
  label: z.string().min(1).max(32),
  url: z.string().url().max(512),
});

export const SavedGameSchema = z.object({
  id: z.string().min(1).regex(/^[a-z0-9-]+$/),
  clientId: z.string().refine((v) => v === '' || /^\d{17,20}$/.test(v), {
    message: 'Application ID must be 17-20 digits or empty until resolved',
  }),
  name: z.string().min(1).max(80),
  customNameOverride: z.string().max(128).optional(),
  defaultActivityType: ActivityTypeSchema.default(0),
  defaultStatusDisplayType: StatusDisplayTypeSchema.default(0),
  iconUrl: z.string().max(256).nullable().optional(),
  largeText: z.string().max(128).optional(),
  largeUrl: OptionalUrlSchema,
  smallImage: z.string().max(300).nullable().optional(),
  smallText: z.string().max(128).optional(),
  smallUrl: OptionalUrlSchema,
  source: z.enum(['catalog', 'custom']).default('catalog'),
  regionTag: z.string().max(20).optional(),
  tags: z.array(z.string().min(1).max(24)).max(12).default([]),
  enabled: z.boolean().default(true),
  pinned: z.boolean().default(false),
  catalogHints: z.array(z.string()).optional(),
  presets: z.array(ActivityPresetSchema).min(1),
  buttons: z.array(PresenceButtonSchema).max(2).optional(),
  stubOverrideExecutableName: z.string().max(260).optional(),
});

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const QuietHoursSchema = z.object({
  enabled: z.boolean().default(false),
  startHHMM: z.string().regex(HHMM_RE).default('02:00'),
  endHHMM: z.string().regex(HHMM_RE).default('08:00'),
});

export const IdleAfkSchema = z.object({
  enabled: z.boolean().default(false),
  thresholdMinutes: z.number().int().min(1).max(240).default(15),
  behavior: z.enum(['hide', 'afk_status']).default('hide'),
  afkDetails: z.string().max(128).default('Away from Keyboard'),
  afkState: z.string().max(128).default('Be Right Back'),
});

export const ConflictPauseSchema = z.object({
  enabled: z.boolean().default(false),
  watchedProcesses: z.array(z.string().min(1).max(120)).max(50).default([]),
});

export const AppSettingsSchema = z.object({
  minimizeToTray: z.boolean().default(true),
  startWithWindows: z.boolean().default(false),
  startupBehavior: z.enum(['idle', 'resume_last']).default('idle'),
  theme: z.enum(['obsidian', 'oled', 'slate']).default('obsidian'),
  preferredPipeIndex: z.number().int().min(0).max(9).nullable().default(null),
  lastActiveGameId: z.string().nullable().default(null),
  globalToggleHotkey: z.string().max(80).default(''),
  globalAfkHotkey: z.string().max(80).default(''),
  templateVars: z
    .object({
      region: z.string().max(40).default('Global'),
      rank: z.string().max(40).default('Unranked'),
    })
    .default({ region: 'Global', rank: 'Unranked' }),
  quietHours: QuietHoursSchema.default({}),
  idleAfk: IdleAfkSchema.default({}),
  conflictPause: ConflictPauseSchema.default({}),
  priorityRegistry: PriorityRegistryConfigSchema.default({
    ...DEFAULT_PRIORITY_REGISTRY_CONFIG,
    priorityMode: 'top_priority',
  }),
});
