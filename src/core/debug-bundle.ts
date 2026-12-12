import os from 'node:os';
import type { StructuredLogEntry } from './logger';
import type { AppSettings, CatalogStatus, IpcTraceEntry, SessionSnapshot } from '../shared/types';

export interface DebugBundle {
  generatedAt: string;
  appVersion: string;
  versions: {
    electron: string;
    node: string;
    platform: string;
    osRelease: string;
  };
  catalog: CatalogStatus;
  session: SessionSnapshot;
  settingsRedacted: Omit<AppSettings, 'templateVars'>;
  recentIpcFrames: IpcTraceEntry[];
  recentLogs: StructuredLogEntry[];
}

export interface BuildDebugBundleInput {
  appVersion: string;
  electronVersion?: string;
  catalog: CatalogStatus;
  session: SessionSnapshot;
  settings: AppSettings;
  recentIpcFrames: IpcTraceEntry[];
  recentLogs: StructuredLogEntry[];
}

const WIN_USER_PATH_RE = /([A-Za-z]:\\Users\\)([^\\/:*?"<>|\r\n]+)/gi;
const POSIX_USER_PATH_RE = /(\/(?:Users|home)\/)([^/\s\r\n]+)/g;

export function redactUserPaths(text: string): string {
  return text
    .replace(WIN_USER_PATH_RE, '<USER_HOME>')
    .replace(POSIX_USER_PATH_RE, '<USER_HOME>');
}

function redactValue(value: unknown): unknown {
  if (typeof value === 'string') return redactUserPaths(value);
  if (Array.isArray(value)) return value.map(redactValue);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = redactValue(v);
    }
    return out;
  }
  return value;
}

export function buildDebugBundle(input: BuildDebugBundleInput): DebugBundle {
  const { templateVars: _omitted, ...settingsRedacted } = input.settings;

  const redactedLogs = input.recentLogs.slice(-50).map((entry) => ({
    ...entry,
    message: redactUserPaths(entry.message),
    meta: entry.meta ? (redactValue(entry.meta) as Record<string, unknown>) : undefined,
  }));

  const redactedSession: SessionSnapshot = {
    ...input.session,
    errorMessage: input.session.errorMessage
      ? redactUserPaths(input.session.errorMessage)
      : undefined,
  };

  return {
    generatedAt: new Date().toISOString(),
    appVersion: input.appVersion,
    versions: {
      electron: input.electronVersion ?? process.versions.electron ?? 'unknown',
      node: process.versions.node,
      platform: process.platform,
      osRelease: os.release(),
    },
    catalog: input.catalog,
    session: redactedSession,
    settingsRedacted,
    recentIpcFrames: input.recentIpcFrames.slice(-25),
    recentLogs: redactedLogs,
  };
}
