import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { StructuredLogger } from '../core/logger';

export const CURRENT_LIBRARY_SCHEMA_VERSION = 2;

export interface VersionedEnvelope<T> {
  schemaVersion: number;
  updatedAt: number;
  data: T;
}

export interface AtomicWriteOptions {
  backupExisting?: boolean;
}

/**
 * Atomically writes JSON data to disk via a temporary file rename, optionally backing up the prior file.
 */
export function atomicWriteJson(
  filePath: string,
  data: unknown,
  options: AtomicWriteOptions = {}
): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const tmpPath = `${filePath}.tmp`;
  const bakPath = `${filePath}.bak`;

  if (options.backupExisting !== false && fs.existsSync(filePath)) {
    try {
      fs.copyFileSync(filePath, bakPath);
    } catch {
      // Non-fatal backup failure
    }
  }

  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

/**
 * Reads and validates JSON from a file or its `.bak` fallback.
 */
export function readJsonWithRecovery<T>(
  filePath: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>
): T | null {
  for (const candidate of [filePath, `${filePath}.bak`]) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const parsed: unknown = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      return schema.parse(parsed);
    } catch {
      // Try backup next
    }
  }
  return null;
}

function getV1BackupPath(libraryPath: string): string {
  const parsed = path.parse(libraryPath);
  return path.join(parsed.dir, `${parsed.name}.v1.bak.json`);
}

function getCorruptBackupPath(libraryPath: string, timestamp: number): string {
  const parsed = path.parse(libraryPath);
  return path.join(parsed.dir, `${parsed.name}.corrupt-${timestamp}.json`);
}

function parseLibraryPayload<T>(
  rawText: string,
  listSchema: z.ZodType<T[], z.ZodTypeDef, unknown>
): { items: T[]; wasV1Array: boolean } {
  const parsed: unknown = JSON.parse(rawText);

  if (Array.isArray(parsed)) {
    return { items: listSchema.parse(parsed), wasV1Array: true };
  }

  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    'schemaVersion' in parsed &&
    (parsed as Record<string, unknown>).schemaVersion === CURRENT_LIBRARY_SCHEMA_VERSION &&
    'data' in parsed
  ) {
    const items = listSchema.parse((parsed as Record<string, unknown>).data);
    return { items, wasV1Array: false };
  }

  throw new Error('Unrecognized library schema format');
}

export function createLibraryEnvelope<T>(items: T[], updatedAt = Date.now()): VersionedEnvelope<T[]> {
  return {
    schemaVersion: CURRENT_LIBRARY_SCHEMA_VERSION,
    updatedAt,
    data: items,
  };
}

/**
 * Reads `library.json`, automatically migrating V1 bare arrays to a V2 envelope with `.v1.bak.json` backup
 * and preserving corrupt files before falling back to `.bak` / `.v1.bak.json`.
 */
export function readAndMigrateLibrary<T>(
  libraryPath: string,
  itemSchema: z.ZodType<T, z.ZodTypeDef, unknown>,
  logger?: StructuredLogger
): T[] | null {
  const listSchema = z.array(itemSchema);
  const v1BakPath = getV1BackupPath(libraryPath);
  const bakPath = `${libraryPath}.bak`;

  if (fs.existsSync(libraryPath)) {
    try {
      const rawText = fs.readFileSync(libraryPath, 'utf8');
      const { items, wasV1Array } = parseLibraryPayload(rawText, listSchema);

      if (wasV1Array) {
        if (!fs.existsSync(v1BakPath)) {
          fs.copyFileSync(libraryPath, v1BakPath);
        }
        const envelope = createLibraryEnvelope(items);
        atomicWriteJson(libraryPath, envelope);
        logger?.info('storage', 'Migrated V1 library array to V2 schema envelope', {
          itemCount: items.length,
          v1Backup: v1BakPath,
        });
      }

      return items;
    } catch (err) {
      const corruptPath = getCorruptBackupPath(libraryPath, Date.now());
      try {
        fs.copyFileSync(libraryPath, corruptPath);
        logger?.error('storage', 'Corrupt library.json preserved; attempting backup recovery', {
          corruptPath,
          error: err instanceof Error ? err.message : String(err),
        });
      } catch {
        // Ignore copy error if source became unreadable
      }
    }
  }

  for (const candidate of [bakPath, v1BakPath]) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const rawText = fs.readFileSync(candidate, 'utf8');
      const { items, wasV1Array } = parseLibraryPayload(rawText, listSchema);

      if (wasV1Array && !fs.existsSync(v1BakPath)) {
        fs.copyFileSync(candidate, v1BakPath);
      }

      const envelope = createLibraryEnvelope(items);
      atomicWriteJson(libraryPath, envelope, { backupExisting: false });
      logger?.warn('storage', 'Recovered library.json from backup', {
        candidate,
        itemCount: items.length,
      });
      return items;
    } catch {
      // Try next backup candidate
    }
  }

  return null;
}
