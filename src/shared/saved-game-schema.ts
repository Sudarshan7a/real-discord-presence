import { z } from 'zod';
import { SavedGameSchema } from '../games/schema';

export const PrestigeModeSchema = z.enum(['strict', 'balanced', 'off']);
export type PrestigeMode = z.infer<typeof PrestigeModeSchema>;

export const V4SavedGameOverridesSchema = z.object({
  customDetailsTemplate: z.string().max(256).optional(),
  customStateTemplate: z.string().max(256).optional(),
  c6PublicHandle: z.string().max(80).optional(),
  stubOverrideExecutableName: z.string().max(260).optional(),
  stubEnabled: z.boolean().default(false),
});
export type V4SavedGameOverrides = z.infer<typeof V4SavedGameOverridesSchema>;

export const SavedGameV4Schema = SavedGameSchema.extend({
  schemaVersion: z.literal(4).default(4),
  prestigeMode: PrestigeModeSchema.default('strict'),
  v4Overrides: V4SavedGameOverridesSchema.default({}),
});
export type SavedGameV4 = z.infer<typeof SavedGameV4Schema>;

export function normalizeSavedGameToV4(raw: unknown): SavedGameV4 {
  const base = SavedGameSchema.parse(raw);
  const rawObj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const prestigeMode = PrestigeModeSchema.safeParse(rawObj['prestigeMode']);
  const v4Overrides = V4SavedGameOverridesSchema.safeParse(rawObj['v4Overrides']);

  return {
    ...base,
    schemaVersion: 4,
    prestigeMode: prestigeMode.success ? prestigeMode.data : 'strict',
    v4Overrides: v4Overrides.success ? v4Overrides.data : { stubEnabled: false },
  };
}
