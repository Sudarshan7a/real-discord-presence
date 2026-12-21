import {
  MAX_APP_NAME_LENGTH,
  MAX_SUPPRESSED_APPS,
  type ActivePidSource,
  type BridgeStoreHookStatus,
  type RegisteredGamesSyncResult,
} from '../../native-engine/priority-registry-types';

export type BadgeTone = 'ok' | 'warn' | 'muted' | 'error';

export interface FormattedBadge {
  label: string;
  detail: string;
  tone: BadgeTone;
}

export const COMMON_COMPETING_APP_CHIPS: readonly string[] = [
  'Freebuff',
  'Visual Studio Code',
  'Cursor',
  'PreMiD',
];

export function addSuppressedAppName(
  current: readonly string[],
  rawInput: string,
): string[] {
  const cleaned = rawInput.trim().slice(0, MAX_APP_NAME_LENGTH);
  if (!cleaned) return [...current];
  const lower = cleaned.toLowerCase();
  if (current.some((item) => item.toLowerCase() === lower)) {
    return [...current];
  }
  if (current.length >= MAX_SUPPRESSED_APPS) {
    return [...current];
  }
  return [...current, cleaned];
}

export function removeSuppressedAppName(
  current: readonly string[],
  target: string,
): string[] {
  const lower = target.trim().toLowerCase();
  return current.filter((item) => item.toLowerCase() !== lower);
}

export function formatStoreHooksBadge(
  status: BridgeStoreHookStatus | null,
): FormattedBadge {
  if (!status || !status.connected) {
    return {
      label: 'Bridge Offline',
      detail: 'Using native Engine A / IPC priority',
      tone: 'muted',
    };
  }

  const hooked = status.hookedStores.length;
  const total = hooked + status.missingStores.length;
  if (status.missingStores.length === 0) {
    return {
      label: `${hooked}/${total} Hooked`,
      detail: `Mode: ${status.priorityMode.replace('_', ' ')}`,
      tone: 'ok',
    };
  }

  return {
    label: `${hooked}/${total} Degraded`,
    detail: `Missing: ${status.missingStores.join(', ')}`,
    tone: 'warn',
  };
}

export function formatPidSourceBadge(
  source: ActivePidSource,
  pid: number | null,
): FormattedBadge {
  const pidText = pid !== null ? `PID ${pid}` : 'Idle';
  switch (source) {
    case 'engine-b':
      return { label: pidText, detail: 'Engine B Synthetic PID', tone: 'ok' };
    case 'engine-a':
      return { label: pidText, detail: 'Engine A Rust Stub PID', tone: 'ok' };
    case 'electron':
      return { label: pidText, detail: 'Electron Fallback PID', tone: 'muted' };
  }
}

export function formatRegisteredGamesBadge(
  result: RegisteredGamesSyncResult | null,
): FormattedBadge {
  if (!result) {
    return {
      label: 'Awaiting Session',
      detail: 'Start a game to sync Settings -> Registered Games',
      tone: 'muted',
    };
  }

  switch (result.status) {
    case 'persisted_verified':
      return {
        label: 'Persisted (Verified)',
        detail: `${result.gameName} via ${result.engine}`,
        tone: 'ok',
      };
    case 'persisted_override':
      return {
        label: 'Persisted (Override)',
        detail: `${result.gameName} via RUNNING_GAME_ADD_OVERRIDE`,
        tone: 'ok',
      };
    case 'pending_poll':
      return {
        label: 'Pending Poll',
        detail: result.reason ?? 'Waiting for Discord RunningGameStore flush',
        tone: 'warn',
      };
    case 'skipped_off':
      return {
        label: 'Sync Off',
        detail: 'Disabled in Studio Settings',
        tone: 'muted',
      };
    case 'skipped_verified_only':
      return {
        label: 'Skipped (Unlisted)',
        detail: 'Enable override fallback to register executables: [] titles',
        tone: 'warn',
      };
    case 'failed':
      return {
        label: 'Sync Failed',
        detail: result.reason ?? 'Could not dispatch Registered Games update',
        tone: 'error',
      };
  }
}
