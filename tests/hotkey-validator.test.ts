import { describe, expect, it } from 'vitest';
import { validateAccelerator } from '../src/shared/hotkey-validator';

describe('validateAccelerator', () => {
  it('allows empty strings to clear hotkeys', () => {
    expect(validateAccelerator('   ')).toEqual({ valid: true, normalized: '' });
  });

  it('rejects bare single keys or modifier-only combinations', () => {
    expect(validateAccelerator('P').valid).toBe(false);
    expect(validateAccelerator('Ctrl+Alt').valid).toBe(false);
  });

  it('accepts valid modifier+key accelerators', () => {
    expect(validateAccelerator('CommandOrControl + Alt + P')).toEqual({
      valid: true,
      normalized: 'CommandOrControl+Alt+P',
    });
  });
});
