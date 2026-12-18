import { describe, expect, it } from 'vitest';
import { StubSafetyPolicy } from '../../src/core/stub-safety-policy';
import type { ResolvedStubExecutable } from '../../src/shared/stub-schema';

const TIER1_EXE: ResolvedStubExecutable = {
  tier: 'tier1_direct',
  relativePath: 'Balatro.exe',
  parsedArgs: [],
  candidates: [{ relativePath: 'Balatro.exe', parsedArgs: [], hasSubdirs: false }],
  guardedAntiCheatServices: [],
};

describe('Phase S2: StubSafetyPolicy', () => {
  it('blocks NO_WIN32_EXECUTABLE, REAL_GAME_RUNNING, ELEVATION_MISMATCH, and ANTICHEAT_ACTIVE in strict order', async () => {
    const policyTier4 = new StubSafetyPolicy();
    const res4 = await policyTier4.evaluate('123456789012345678', {
      tier: 'tier4_ipc_only',
      relativePath: null,
      parsedArgs: [],
      candidates: [],
      guardedAntiCheatServices: [],
    });
    expect(res4.allowed).toBe(false);
    expect(res4.blockReason).toBe('NO_WIN32_EXECUTABLE');

    const policyRealRunning = new StubSafetyPolicy({
      getRunningExecutables: async () => [{ exeName: 'Balatro.exe', pid: 4444 }],
      getActiveStubPid: () => 9999,
    });
    const resReal = await policyRealRunning.evaluate('123456789012345678', TIER1_EXE);
    expect(resReal.blockReason).toBe('REAL_GAME_RUNNING');

    const policyIgnoreStub = new StubSafetyPolicy({
      getRunningExecutables: async () => [{ exeName: 'Balatro.exe', pid: 9999 }],
      getActiveStubPid: () => 9999,
      checkElevationMismatch: async () => false,
    });
    expect((await policyIgnoreStub.evaluate('123456789012345678', TIER1_EXE)).allowed).toBe(true);

    const policyElev = new StubSafetyPolicy({
      getRunningExecutables: async () => [],
      checkElevationMismatch: async () => true,
    });
    expect((await policyElev.evaluate('123456789012345678', TIER1_EXE)).blockReason).toBe('ELEVATION_MISMATCH');

    const policyAc = new StubSafetyPolicy({
      getRunningExecutables: async () => [],
      checkElevationMismatch: async () => false,
      getActiveAntiCheatRuntimes: async () => ['vgc'],
    });
    const resAc = await policyAc.evaluate('700136079562375258', {
      tier: 'tier5_anticheat_guarded',
      relativePath: 'VALORANT-Win64-Shipping.exe',
      parsedArgs: [],
      candidates: [{ relativePath: 'VALORANT-Win64-Shipping.exe', parsedArgs: [], hasSubdirs: false }],
      guardedAntiCheatServices: ['vgc'],
    });
    expect(resAc.allowed).toBe(false);
    expect(resAc.blockReason).toBe('ANTICHEAT_ACTIVE');
  });
});
