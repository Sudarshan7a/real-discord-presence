import type { IdleAfkConfig } from '../shared/types';

/**
 * Evaluates whether `now` falls inside [startHHMM, endHHMM), supporting overnight midnight wrap-around.
 */
export function isWithinQuietHours(now: Date, startHHMM: string, endHHMM: string): boolean {
  const toMinutes = (hhmm: string): number => {
    const parts = hhmm.split(':');
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
    return Math.max(0, Math.min(23, Math.floor(h))) * 60 + Math.max(0, Math.min(59, Math.floor(m)));
  };

  const cur = now.getHours() * 60 + now.getMinutes();
  const start = toMinutes(startHHMM);
  const end = toMinutes(endHHMM);

  if (start === end) return false;
  return start < end ? cur >= start && cur < end : cur >= start || cur < end;
}

export function shouldTriggerIdleAfk(idleSeconds: number, config: IdleAfkConfig): boolean {
  if (!config.enabled) return false;
  const thresholdSeconds = Math.max(1, config.thresholdMinutes) * 60;
  return idleSeconds >= thresholdSeconds;
}
