import { z } from 'zod';

export const ActivityPresetSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(40),
  details: z.string().max(128).default(''),
  state: z.string().max(128).default(''),
  partySize: z.tuple([z.number().int().min(1), z.number().int().min(1)]).optional(),
});

export const PresenceButtonSchema = z.object({
  label: z.string().min(1).max(32),
  url: z.string().url(),
});

export const SavedGameSchema = z.object({
  id: z.string().min(1).regex(/^[a-z0-9-]+$/),
  clientId: z.string().refine((v) => v === '' || /^\d{17,20}$/.test(v), {
    message: 'Application ID must be 17-20 digits or empty until resolved',
  }),
  name: z.string().min(1).max(80),
  iconUrl: z.string().nullable().optional(),
  source: z.enum(['catalog', 'custom']).default('catalog'),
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
