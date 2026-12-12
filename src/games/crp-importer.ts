import path from 'node:path';
import type { ActivityType, PresenceButton, SavedGame } from '../shared/types';
import { SavedGameSchema } from './schema';

function unescapeXml(raw: string): string {
  return raw
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&')
    .trim();
}

function readTag(xml: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)</${tagName}>`, 'i');
  const match = re.exec(xml);
  return match?.[1] ? unescapeXml(match[1]) : '';
}

function mapCrpActivityType(rawType: string): ActivityType {
  const num = Number(rawType);
  if (num === 2 || num === 3 || num === 5) return num;
  return 0;
}

function nameFromFilename(filename?: string): string {
  if (!filename) return '';
  const base = path.basename(filename, path.extname(filename));
  return base
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function slugifyId(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'customrp-import'
  );
}

/**
 * Parses a legacy CustomRP `.crp` XML preset file into a validated V2 `SavedGame`.
 */
export function parseCrpXml(xmlText: string, filenameHint?: string): SavedGame {
  const trimmed = xmlText.trim();
  if (!trimmed || !trimmed.includes('<')) {
    throw new Error('Selected .crp file is empty or not valid XML.');
  }

  const clientId = readTag(trimmed, 'ID');
  if (!/^\d{17,20}$/.test(clientId)) {
    throw new Error('Invalid or missing Discord Application <ID> (expected 17–20 digits) in .crp file.');
  }

  const details = readTag(trimmed, 'Details').slice(0, 128);
  const state = readTag(trimmed, 'State').slice(0, 128);
  const largeKey = readTag(trimmed, 'LargeKey').slice(0, 256);
  const largeText = readTag(trimmed, 'LargeText').slice(0, 128);
  const smallKey = readTag(trimmed, 'SmallKey').slice(0, 256);
  const smallText = readTag(trimmed, 'SmallText').slice(0, 128);
  const activityType = mapCrpActivityType(readTag(trimmed, 'Type'));

  const buttons: PresenceButton[] = [];
  for (const [textTag, urlTag] of [
    ['Button1Text', 'Button1URL'],
    ['Button2Text', 'Button2URL'],
  ] as const) {
    const label = readTag(trimmed, textTag).slice(0, 32);
    const url = readTag(trimmed, urlTag).slice(0, 512);
    if (label && url) {
      try {
        const parsed = new URL(url);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          buttons.push({ label, url });
        }
      } catch {
        // Skip invalid button URLs
      }
    }
  }

  const derivedName = (largeText || nameFromFilename(filenameHint) || `CustomRP ${clientId.slice(-4)}`).slice(0, 80);

  return SavedGameSchema.parse({
    id: slugifyId(derivedName),
    clientId,
    name: derivedName,
    defaultActivityType: activityType,
    defaultStatusDisplayType: 0,
    iconUrl: largeKey || null,
    largeText: largeText || undefined,
    smallImage: smallKey || null,
    smallText: smallText || undefined,
    source: 'custom',
    tags: ['CustomRP'],
    enabled: true,
    pinned: false,
    presets: [
      {
        id: 'default',
        label: 'Imported Preset',
        activityType,
        details: details || 'In Game',
        state: state || 'Playing',
        smallImage: smallKey || undefined,
        smallText: smallText || undefined,
      },
    ],
    buttons: buttons.length > 0 ? buttons : undefined,
  });
}
