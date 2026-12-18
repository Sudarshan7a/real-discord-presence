import os from 'node:os';
import path from 'node:path';

export interface EnvPathOverrides {
  LOCALAPPDATA?: string;
  APPDATA?: string;
  USERPROFILE?: string;
  PROGRAMFILES_X86?: string;
  STEAM_ROOT?: string;
}

const UNSAFE_TRAVERSAL_RE = /(^|[\\/])\.\.([\\/]|$)/;

export function resolveSafeGamePath(
  template: string,
  overrides: EnvPathOverrides = {}
): string | null {
  const raw = template.trim();
  if (!raw || raw.startsWith('\\\\') || raw.startsWith('//')) {
    return null;
  }

  const envMap: Record<string, string> = {
    LOCALAPPDATA: overrides.LOCALAPPDATA ?? process.env['LOCALAPPDATA'] ?? path.join(os.homedir(), 'AppData', 'Local'),
    APPDATA: overrides.APPDATA ?? process.env['APPDATA'] ?? path.join(os.homedir(), 'AppData', 'Roaming'),
    USERPROFILE: overrides.USERPROFILE ?? process.env['USERPROFILE'] ?? os.homedir(),
    'PROGRAMFILES(X86)': overrides.PROGRAMFILES_X86 ?? process.env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)',
    STEAM_ROOT: overrides.STEAM_ROOT ?? process.env['STEAM_ROOT'] ?? 'C:\\Program Files (x86)\\Steam',
  };

  let anchorRoot = '';
  const expanded = raw.replace(/%([A-Za-z0-9_()]+)%/g, (_m, varName: string) => {
    const val = envMap[varName.toUpperCase()];
    if (!val) return '';
    if (!anchorRoot) anchorRoot = path.resolve(val);
    return val;
  });

  if (!expanded || expanded.includes('%')) {
    return null;
  }
  if (UNSAFE_TRAVERSAL_RE.test(raw) || UNSAFE_TRAVERSAL_RE.test(expanded)) {
    return null;
  }

  const resolved = path.resolve(expanded);
  if (anchorRoot) {
    const normRoot = anchorRoot.endsWith(path.sep) ? anchorRoot : anchorRoot + path.sep;
    if (resolved !== anchorRoot && !resolved.toLowerCase().startsWith(normRoot.toLowerCase())) {
      return null;
    }
  }
  return resolved;
}
