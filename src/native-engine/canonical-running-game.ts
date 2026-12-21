import { sanitizeRelativeExePath, slugifyGameName } from './detectable-catalog';
import {
  CanonicalRunningGameSchema,
  type CanonicalRunningGame,
  type ResolvedDetectableEntry,
} from './priority-registry-types';

export const SYNTHETIC_PID_MIN = 910_000;
export const SYNTHETIC_PID_RANGE = 89_999; // 910,000 .. 999,998 (avoids real low Windows PIDs)

/**
 * Derives a deterministic, non-colliding synthetic PID in [910000, 999998]
 * from a Discord Application ID using FNV-1a 32-bit hashing.
 */
export function deriveSyntheticPid(appId: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < appId.length; i += 1) {
    hash ^= appId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const unsigned = hash >>> 0;
  return SYNTHETIC_PID_MIN + (unsigned % SYNTHETIC_PID_RANGE);
}

export interface BuildCanonicalGameInput {
  entry: ResolvedDetectableEntry;
  startMs: number;
  syntheticPid?: number;
}

/**
 * Constructs a strict CanonicalRunningGame object formatted for Discord's
 * RunningGameStore RUNNING_GAMES_CHANGE reducer and gamesSeen persistence.
 */
export function buildCanonicalRunningGame(
  input: BuildCanonicalGameInput,
): CanonicalRunningGame {
  const { entry, startMs } = input;
  const fallbackSlug = slugifyGameName(entry.canonicalName);
  const safePath = sanitizeRelativeExePath(entry.relPath) ?? {
    relPath: `${fallbackSlug}/${fallbackSlug}.exe`,
    exeName: `${fallbackSlug}.exe`,
  };

  const exePath = `c:/games/${entry.appId}/${safePath.relPath}`;
  const winPath = exePath.replace(/\//g, '\\');
  const argsSuffix =
    entry.arguments.length > 0
      ? ` ${entry.arguments
          .map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg))
          .join(' ')}`
      : '';
  const pid = input.syntheticPid ?? deriveSyntheticPid(entry.appId);

  return CanonicalRunningGameSchema.parse({
    id: entry.appId,
    name: entry.canonicalName,
    exeName: safePath.exeName,
    exePath,
    cmdLine: `"${winPath}"${argsSuffix}`,
    processName: entry.canonicalName,
    pid,
    pidPath: [pid],
    hidden: false,
    isLauncher: false,
    elevated: false,
    sandboxed: false,
    start: Math.floor(startMs),
    lastFocused: Math.max(1, Math.floor(startMs / 1000)),
    verified: entry.verified,
  });
}
