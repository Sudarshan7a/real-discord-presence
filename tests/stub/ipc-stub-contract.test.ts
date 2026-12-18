import { describe, expect, it } from 'vitest';
import {
  formatEligibilityReadout,
  getCompatibilityPillLabel,
} from '../../src/core/stub-ui-formatters';
import { StubRuntimeStateSchema } from '../../src/shared/stub-schema';

describe('Phase S4: Stub IPC Schema & UI State Readouts', () => {
  it('validates StubRuntimeStateSchema defaults and formats compatibility pills + 120s eligibility timer', () => {
    const base = StubRuntimeStateSchema.parse({
      active: true,
      appId: '762434991303950386',
      pid: 4242,
      stagedExePath: 'C:\\stubs\\GenshinImpact.exe',
      startedAtMs: 1_000_000,
      historyEligible: false,
      tier: 'tier1_direct',
      blockReason: null,
      multiDiscordClientWarning: true,
    });

    expect(base.enabled).toBe(false);
    expect(getCompatibilityPillLabel(base)).toBe('History Sync Ready');
    expect(getCompatibilityPillLabel({ ...base, tier: 'tier4_ipc_only' })).toBe(
      'IPC Only · No Win32 Signature'
    );
    expect(getCompatibilityPillLabel({ ...base, blockReason: 'ANTICHEAT_ACTIVE' })).toBe(
      'Paused · Anti-Cheat Active'
    );

    expect(formatEligibilityReadout(1_000_000, 1_074_000)).toBe(
      'Warming up (01:14 / 02:00 to commit "Last played")'
    );
    expect(formatEligibilityReadout(1_000_000, 1_155_000)).toBe(
      'History Eligible (02:35 active)'
    );
  });
});
