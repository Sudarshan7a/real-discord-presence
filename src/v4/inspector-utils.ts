import type { InspectorEventEntry } from './telemetry-types';

export function sanitizeInspectorExport(entries: InspectorEventEntry[]): string {
  const raw = JSON.stringify(entries, null, 2);
  return raw
    .replace(/[A-Za-z]:\\\\?Users\\\\?[^\\/"'\s]+/gi, 'C:\\Users\\<REDACTED>')
    .replace(/\/Users\/[^/"'\s]+/gi, '/Users/<REDACTED>')
    .replace(/(password|token|apikey|api_key)\s*[:=]\s*["']?[^"'\s,}]+/gi, '$1=<REDACTED>');
}
