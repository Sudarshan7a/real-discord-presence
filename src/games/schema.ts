import { z } from 'zod';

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
  largeImageOverride: z.string().max(256).optional(),
  largeText: z.string().max(128).optional(),
  largeUrl: OptionalUrlSchema,
  smallImage: z.string().max(256).optional(),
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
  smallImage: z.string().max(256).nullable().optional(),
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
});

export const AppSettingsSchema = z.object({
  minimizeToTray: z.boolean().default(true),
  startWithWindows: z.boolean().default(false),
});
