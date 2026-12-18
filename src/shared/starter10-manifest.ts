import { z } from 'zod';
import starter10Raw from './starter10-manifest.json';

export const StarterArchetypeSchema = z.enum([
  'multi_folder_win32',
  'direct_win32',
  'deep_unreal_win32',
  'classic_verified_win32',
  'subfolder_win32',
  'deep_unreal_filtered',
  'steam_win32',
  'empty_exe_steam_acf',
  'anticheat_guarded',
]);
export type StarterArchetype = z.infer<typeof StarterArchetypeSchema>;

export const StarterAntiCheatGuardSchema = z.enum([
  'none',
  'vanguard',
  'battleye',
  'eac',
  'faceit',
  'ace',
]);
export type StarterAntiCheatGuard = z.infer<typeof StarterAntiCheatGuardSchema>;

export const Starter10EntrySchema = z.object({
  order: z.number().int().min(1).max(10),
  packId: z.string().min(1).regex(/^[a-z0-9-]+$/),
  name: z.string().min(1).max(128),
  applicationId: z.string().regex(/^[0-9]{17,20}$/),
  archetype: StarterArchetypeSchema,
  whatItProves: z.string().min(1),
  fallbackExeName: z.string().min(1).nullable(),
  fallbackRelativePath: z.string().min(1).nullable(),
  fallbackArguments: z.array(z.string()).default([]),
  fallbackSteamAppId: z.string().regex(/^[0-9]+$/).nullable().default(null),
  fallbackSteamInstallDir: z.string().min(1).nullable().default(null),
  antiCheatGuard: StarterAntiCheatGuardSchema.default('none'),
});
export type Starter10Entry = z.infer<typeof Starter10EntrySchema>;

export const Starter10ManifestSchema = z
  .array(Starter10EntrySchema)
  .length(10)
  .superRefine((entries, ctx) => {
    const packIds = new Set<string>();
    const appIds = new Set<string>();
    const orders = new Set<number>();
    for (const [idx, entry] of entries.entries()) {
      if (packIds.has(entry.packId)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Duplicate packId: ${entry.packId}`, path: [idx, 'packId'] });
      }
      if (appIds.has(entry.applicationId)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Duplicate applicationId: ${entry.applicationId}`, path: [idx, 'applicationId'] });
      }
      if (orders.has(entry.order)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Duplicate order: ${entry.order}`, path: [idx, 'order'] });
      }
      packIds.add(entry.packId);
      appIds.add(entry.applicationId);
      orders.add(entry.order);
    }
  });

export const STARTER10_MANIFEST: readonly Starter10Entry[] = Starter10ManifestSchema.parse(starter10Raw);

export const STARTER10_BY_PACK_ID: ReadonlyMap<string, Starter10Entry> = new Map(
  STARTER10_MANIFEST.map((entry) => [entry.packId, entry])
);

const EXCLUDED_UTILITY_RE =
  /(?:-test\.exe$|crashhandler|crashreporter|unins|setup|updater|launcher|eac_launcher|beservice|easyanticheat|vgc\.exe$|vgtray\.exe$|sguard64\.exe$|faceitservice\.exe$)/i;

export interface RawCandidateExe {
  name: string;
  os: string;
  is_launcher?: boolean;
  arguments?: string | null;
}

export interface RankedStarterCandidate {
  name: string;
  arguments: string | null;
  score: number;
}

export function sanitizeStarterExePath(rawName: string): string | null {
  const trimmed = rawName.trim();
  if (!trimmed || trimmed.startsWith('\\\\') || trimmed.startsWith('//')) return null;

  const stripped = trimmed.replace(/^>+/, '').replace(/^[/\\]+/, '');
  if (!stripped || /^[A-Za-z]:/.test(stripped)) return null;

  const segments = stripped.replace(/\\/g, '/').split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || /[:*?"<>|]/.test(seg)) return null;
  }

  const file = segments[segments.length - 1] ?? '';
  if (!file.toLowerCase().endsWith('.exe')) return null;
  return segments.join('/');
}

export function normalizeDiscordExclusions(raw: unknown): string[] {
  const out: string[] = [];
  const pushRule = (val: unknown, asRegex = false) => {
    if (typeof val !== 'string' || !val.trim()) return;
    const t = val.trim();
    out.push(asRegex && !t.startsWith('/') ? `/${t}/i` : t);
  };

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') pushRule(item);
      else if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        if (obj.os && obj.os !== 'win32') continue;
        pushRule(obj.executable ?? obj.name);
        pushRule(obj.pattern, true);
      }
    }
    return out;
  }

  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.executables)) {
      for (const exe of obj.executables) pushRule(exe);
    }
    if (Array.isArray(obj.exclusions)) {
      for (const exc of obj.exclusions) pushRule(exc);
    }
    if (Array.isArray(obj.patterns)) {
      for (const pat of obj.patterns) pushRule(pat, true);
    }
  }
  return out;
}

function parseRegexExclusion(pattern: string): RegExp | null {
  if (!pattern.startsWith('/')) return null;
  const lastSlash = pattern.lastIndexOf('/');
  if (lastSlash <= 0) return null;
  try {
    return new RegExp(pattern.slice(1, lastSlash), pattern.slice(lastSlash + 1) || 'i');
  } catch {
    return null;
  }
}

export function isStarterCandidateExcluded(
  rawName: string,
  isLauncher = false,
  discordExclusions: readonly string[] = []
): boolean {
  if (isLauncher) return true;
  const normalized = sanitizeStarterExePath(rawName);
  if (!normalized) return true;

  const lowerPath = normalized.toLowerCase();
  const baseName = lowerPath.split('/').pop() ?? lowerPath;
  if (EXCLUDED_UTILITY_RE.test(baseName) || EXCLUDED_UTILITY_RE.test(lowerPath)) {
    return true;
  }

  for (const rule of discordExclusions) {
    const trimmed = rule.trim();
    if (!trimmed) continue;
    const regex = parseRegexExclusion(trimmed);
    if (regex) {
      if (regex.test(normalized) || regex.test(baseName)) return true;
      continue;
    }
    const normRule = trimmed.replace(/^>+/, '').replace(/^[/\\]+/, '').replace(/\\/g, '/').toLowerCase();
    if (normRule === lowerPath || normRule === baseName) return true;
  }

  return false;
}

export function selectStarter10Candidate(
  executables: readonly RawCandidateExe[] | undefined,
  discordExclusions: readonly string[] = []
): {
  win32NonLauncherCount: number;
  selected: RankedStarterCandidate | null;
  candidates: RankedStarterCandidate[];
} {
  const list = Array.isArray(executables) ? executables : [];
  const win32NonLauncher = list.filter(
    (e) => e && e.os === 'win32' && !e.is_launcher && typeof e.name === 'string' && e.name.trim().length > 0
  );

  const ranked: RankedStarterCandidate[] = [];
  for (const exe of win32NonLauncher) {
    const sanitized = sanitizeStarterExePath(exe.name);
    if (!sanitized || isStarterCandidateExcluded(exe.name, Boolean(exe.is_launcher), discordExclusions)) {
      continue;
    }
    const args = typeof exe.arguments === 'string' && exe.arguments.trim().length > 0 ? exe.arguments.trim() : null;
    const baseName = (sanitized.split('/').pop() ?? sanitized).toLowerCase();
    let score = (!args ? 40 : 0) + (baseName.endsWith('-shipping.exe') ? 25 : 0) + (sanitized.includes('/') ? 15 : 0);
    score -= Math.max(0, Math.floor((sanitized.length - 40) / 10));
    ranked.push({ name: sanitized, arguments: args, score });
  }

  ranked.sort((a, b) => b.score - a.score || a.name.length - b.name.length || a.name.localeCompare(b.name));
  return {
    win32NonLauncherCount: win32NonLauncher.length,
    selected: ranked[0] ?? null,
    candidates: ranked,
  };
}
