import type { StubRuntimeState } from '../shared/stub-schema';

function formatMmSs(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function getCompatibilityPillLabel(state: StubRuntimeState): string {
  if (state.blockReason === 'ANTICHEAT_ACTIVE') return 'Paused · Anti-Cheat Active';
  if (state.blockReason === 'REAL_GAME_RUNNING') return 'Paused · Real Game Running';
  if (state.blockReason === 'ELEVATION_MISMATCH') return 'Paused · Elevation Mismatch';
  if (state.tier === 'tier4_ipc_only') return 'IPC Only · No Win32 Signature';
  return 'History Sync Ready';
}

export function formatEligibilityReadout(startedAtMs: number | null, nowMs: number): string {
  if (!startedAtMs) return 'Idle (02:00 required)';
  const elapsedSec = Math.max(0, (nowMs - startedAtMs) / 1000);
  if (elapsedSec < 120) {
    return `Warming up (${formatMmSs(elapsedSec)} / 02:00 to commit "Last played")`;
  }
  return `History Eligible (${formatMmSs(elapsedSec)} active)`;
}
