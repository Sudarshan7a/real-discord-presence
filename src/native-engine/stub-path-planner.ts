import fs from 'node:fs/promises';
import path from 'node:path';
import { sanitizeRelativeExePath } from './detectable-catalog';
import type { ResolvedDetectableEntry } from './priority-registry-types';

export const MAX_CACHED_STUB_GAMES = 20;

export interface PlannedStubTarget {
  appId: string;
  appCacheDir: string;
  targetExePath: string;
  relPath: string;
  exeName: string;
  arguments: string[];
  peVersionInfo: StubPeVersionInfo;
}

export interface StubPeVersionInfo {
  productName: string;
  fileDescription: string;
  originalFilename: string;
  internalName: string;
  companyName: string;
}

/**
 * Ensures `candidatePath` stays strictly inside `rootDir` after normalization.
 * Guards against traversal, drive-letter jumps, and prefix tricks (e.g. `stubs2`).
 */
export function assertPathInsideRoot(rootDir: string, candidatePath: string): string {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedCandidate = path.resolve(candidatePath);
  const rootWithSep = resolvedRoot.endsWith(path.sep)
    ? resolvedRoot
    : `${resolvedRoot}${path.sep}`;

  const compareRoot =
    process.platform === 'win32' ? rootWithSep.toLowerCase() : rootWithSep;
  const compareCandidate =
    process.platform === 'win32' ? resolvedCandidate.toLowerCase() : resolvedCandidate;

  if (!compareCandidate.startsWith(compareRoot)) {
    throw new Error(
      `Blocked stub staging path outside cache root: ${candidatePath}`,
    );
  }
  return resolvedCandidate;
}

/**
 * Computes the relative-suffix staging path `<cacheRoot>/<appId>/<relPath>` and
 * matching PE VERSIONINFO fields for resedit stamping.
 */
export function planStubStagingTarget(
  cacheRootDir: string,
  entry: ResolvedDetectableEntry,
): PlannedStubTarget {
  if (!/^\d{17,20}$/.test(entry.appId)) {
    throw new Error(`Invalid appId for stub staging: ${entry.appId}`);
  }

  const sanitized = sanitizeRelativeExePath(entry.relPath);
  if (!sanitized) {
    throw new Error(`Unsafe relative executable path: ${entry.relPath}`);
  }

  const appCacheDir = assertPathInsideRoot(
    cacheRootDir,
    path.join(cacheRootDir, entry.appId),
  );
  const targetExePath = assertPathInsideRoot(
    appCacheDir,
    path.join(appCacheDir, ...sanitized.relPath.split('/')),
  );

  const stem = sanitized.exeName.replace(/\.exe$/i, '');

  return {
    appId: entry.appId,
    appCacheDir,
    targetExePath,
    relPath: sanitized.relPath,
    exeName: sanitized.exeName,
    arguments: [...entry.arguments],
    peVersionInfo: {
      productName: entry.canonicalName,
      fileDescription: entry.canonicalName,
      originalFilename: sanitized.exeName,
      internalName: stem,
      companyName: entry.canonicalName,
    },
  };
}

/**
 * Touches the app cache directory mtime and enforces the 20-game LRU limit by
 * removing whole `<cacheRoot>/<appId>` subtrees (preventing orphaned subfolders).
 */
export async function touchAndPruneStubCacheLru(
  cacheRootDir: string,
  activeAppId: string,
  maxGames = MAX_CACHED_STUB_GAMES,
): Promise<string[]> {
  await fs.mkdir(cacheRootDir, { recursive: true });

  const activeDir = assertPathInsideRoot(
    cacheRootDir,
    path.join(cacheRootDir, activeAppId),
  );
  try {
    const now = new Date();
    await fs.utimes(activeDir, now, now);
  } catch {
    // Directory may not exist yet before first copy; ignore
  }

  const entries = await fs.readdir(cacheRootDir, { withFileTypes: true });
  const gameDirs: Array<{ name: string; fullPath: string; mtimeMs: number }> = [];

  for (const dirent of entries) {
    if (!dirent.isDirectory()) continue;
    if (!/^\d{17,20}$/.test(dirent.name)) continue;
    const fullPath = assertPathInsideRoot(
      cacheRootDir,
      path.join(cacheRootDir, dirent.name),
    );
    try {
      const stat = await fs.stat(fullPath);
      gameDirs.push({ name: dirent.name, fullPath, mtimeMs: stat.mtimeMs });
    } catch {
      // Ignore concurrent removals
    }
  }

  if (gameDirs.length <= maxGames) return [];

  // Sort oldest first; never evict the currently active appId
  gameDirs.sort((a, b) => a.mtimeMs - b.mtimeMs);
  const evicted: string[] = [];
  let remaining = gameDirs.length;

  for (const dir of gameDirs) {
    if (remaining <= maxGames) break;
    if (dir.name === activeAppId) continue;
    await fs.rm(dir.fullPath, { recursive: true, force: true });
    evicted.push(dir.name);
    remaining -= 1;
  }

  return evicted;
}
