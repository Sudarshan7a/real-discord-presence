const MODIFIERS = new Set([
  'ctrl',
  'control',
  'commandorcontrol',
  'cmdorctrl',
  'alt',
  'option',
  'shift',
  'super',
  'meta',
  'command',
  'cmd',
]);

export function validateAccelerator(raw: string): { valid: boolean; normalized: string; reason?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }

  const parts = trimmed
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length < 2) {
    return {
      valid: false,
      normalized: trimmed,
      reason: 'Include at least one modifier key (e.g. CommandOrControl+Alt+P).',
    };
  }

  const keyPart = parts[parts.length - 1]!;
  if (MODIFIERS.has(keyPart.toLowerCase())) {
    return {
      valid: false,
      normalized: trimmed,
      reason: 'Shortcut must end with a non-modifier key (e.g. P or F9).',
    };
  }

  const hasModifier = parts.slice(0, -1).some((p) => MODIFIERS.has(p.toLowerCase()));
  if (!hasModifier) {
    return {
      valid: false,
      normalized: trimmed,
      reason: 'Include a modifier such as CommandOrControl, Ctrl, Alt, or Shift.',
    };
  }

  return { valid: true, normalized: parts.join('+') };
}
