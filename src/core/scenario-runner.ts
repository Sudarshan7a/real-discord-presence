import type { ActivityPreset, SavedGame } from '../shared/types';

export interface ScenarioSelection {
  preset: ActivityPreset;
  stepIndex: number;
  totalSteps: number;
  delayMs: number;
}

export function clampDurationMinutes(minutes?: number, fallbackMinutes = 3): number {
  const raw = minutes ?? fallbackMinutes;
  if (!Number.isFinite(raw)) return fallbackMinutes;
  return Math.max(1, Math.min(180, Math.floor(raw)));
}

/**
 * Computes the next preset step and its chained `setTimeout` delay using `preset.durationMinutes`.
 */
export function getNextScenarioStep(
  game: SavedGame,
  currentPresetId: string | null,
  fallbackMinutes: number
): ScenarioSelection | null {
  if (game.presets.length < 2) return null;

  const currentIdx = game.presets.findIndex((p) => p.id === currentPresetId);
  const safeCurrentIdx = currentIdx >= 0 ? currentIdx : 0;
  const currentPreset = game.presets[safeCurrentIdx]!;
  const nextIdx = (safeCurrentIdx + 1) % game.presets.length;
  const nextPreset = game.presets[nextIdx]!;

  const minutes = clampDurationMinutes(currentPreset.durationMinutes, fallbackMinutes);
  return {
    preset: nextPreset,
    stepIndex: nextIdx + 1,
    totalSteps: game.presets.length,
    delayMs: minutes * 60_000,
  };
}
