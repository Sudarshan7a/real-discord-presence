import type {
  DetectableExecutable,
  ResolvedStubExecutable,
  StubCompatibilityTier,
} from '../shared/stub-schema';

const GUARDED_ANTICHEAT_MAP: Array<{ pattern: RegExp; services: string[] }> = [
  { pattern: /valorant|vanguard|2xko|league of legends/i, services: ['vgc', 'vgtray.exe'] },
  { pattern: /wuthering|client-win64-shipping|deltaforce/i, services: ['SGuard64.exe'] },
  { pattern: /faceit|cs2|counter-strike/i, services: ['FACEITService'] },
  { pattern: /escape ?from ?tarkov|rainbowsix|r6|dayz|pubg/i, services: ['BEService'] },
  { pattern: /fortnite|apex|r5apex|eldenring|deadbydaylight|rust/i, services: ['EasyAntiCheat_EOS'] },
];

export function sanitizeExecutableRelativePath(rawName: string): string | null {
  const trimmed = rawName.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('\\\\') || trimmed.startsWith('//')) return null;

  // Strip leading '>' strict-suffix markers and leading slashes
  const stripped = trimmed.replace(/^>+/, '').replace(/^[/\\]+/, '');
  if (!stripped) return null;
  if (/^[A-Za-z]:/.test(stripped)) return null;

  const normalized = stripped.replace(/\\/g, '/');
  const segments = normalized.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') return null;
    if (/[:*?"<>|]/.test(seg)) return null;
  }

  const last = segments[segments.length - 1] ?? '';
  if (!last.toLowerCase().endsWith('.exe')) return null;

  return segments.join('/');
}

export function tokenizeStubArguments(rawArgs?: string | null): string[] {
  if (!rawArgs) return [];
  const trimmed = rawArgs.trim();
  if (!trimmed) return [];

  const tokens: string[] = [];
  const re = /(?:[^\s"]+|"[^"]*")+/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(trimmed)) !== null) {
    const token = match[0];
    if (token.startsWith('"') && token.endsWith('"') && token.length >= 2) {
      tokens.push(token.slice(1, -1));
    } else {
      tokens.push(token);
    }
  }
  return tokens;
}

export function findGuardedAntiCheatServices(
  titleOrPackId: string,
  exeNames: string[]
): string[] {
  const haystack = `${titleOrPackId} ${exeNames.join(' ')}`;
  const services = new Set<string>();
  for (const entry of GUARDED_ANTICHEAT_MAP) {
    if (entry.pattern.test(haystack)) {
      for (const s of entry.services) services.add(s);
    }
  }
  return Array.from(services);
}

export interface ResolveStubOptions {
  titleOrPackId?: string;
  executables?: DetectableExecutable[];
  fallbackExeNames?: string[];
  overrideExecutableName?: string;
}

export function resolveStubExecutable(opts: ResolveStubOptions): ResolvedStubExecutable {
  const rawList: DetectableExecutable[] =
    opts.executables && opts.executables.length > 0
      ? opts.executables
      : (opts.fallbackExeNames ?? []).map((name) => ({ name, os: 'win32', is_launcher: false }));

  const validCandidates: Array<{ relativePath: string; parsedArgs: string[]; hasSubdirs: boolean }> = [];
  const seen = new Set<string>();

  for (const entry of rawList) {
    if (entry.os !== 'win32' || entry.is_launcher) continue;
    const rel = sanitizeExecutableRelativePath(entry.name);
    if (!rel) continue;
    const key = `${rel.toLowerCase()}|${entry.arguments ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);

    validCandidates.push({
      relativePath: rel,
      parsedArgs: tokenizeStubArguments(entry.arguments),
      hasSubdirs: rel.includes('/'),
    });
  }

  if (validCandidates.length === 0) {
    return {
      tier: 'tier4_ipc_only',
      relativePath: null,
      parsedArgs: [],
      candidates: [],
      guardedAntiCheatServices: [],
    };
  }

  validCandidates.sort((a, b) => {
    const aArgs = a.parsedArgs.length > 0 ? 1 : 0;
    const bArgs = b.parsedArgs.length > 0 ? 1 : 0;
    if (aArgs !== bArgs) return aArgs - bArgs;
    return a.relativePath.length - b.relativePath.length;
  });

  let selected = validCandidates[0]!;
  if (opts.overrideExecutableName) {
    const normOverride = sanitizeExecutableRelativePath(opts.overrideExecutableName);
    if (normOverride) {
      const matched = validCandidates.find(
        (c) => c.relativePath.toLowerCase() === normOverride.toLowerCase()
      );
      if (matched) selected = matched;
    }
  }

  const guarded = findGuardedAntiCheatServices(
    opts.titleOrPackId ?? '',
    validCandidates.map((c) => c.relativePath)
  );

  let tier: StubCompatibilityTier;
  if (guarded.length > 0) {
    tier = 'tier5_anticheat_guarded';
  } else if (selected.hasSubdirs || selected.parsedArgs.length > 0) {
    tier = 'tier2_path_or_args';
  } else {
    tier = 'tier1_direct';
  }

  return {
    tier,
    relativePath: selected.relativePath,
    parsedArgs: selected.parsedArgs,
    candidates: validCandidates,
    guardedAntiCheatServices: guarded,
  };
}
