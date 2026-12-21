import { describe, expect, it } from 'vitest';
import {
  BridgeStoreHookStatusSchema,
  CanonicalRunningGameSchema,
  DEFAULT_PRIORITY_REGISTRY_CONFIG,
  MAX_SUPPRESSED_APPS,
  PriorityRegistryConfigSchema,
  RegisteredGamesSyncResultSchema,
  parsePriorityRegistryConfig,
} from '../priority-registry-types';

describe('priority-registry-types', () => {
  it('provides safe defaults for missing or empty config', () => {
    expect(parsePriorityRegistryConfig(undefined)).toEqual(
      DEFAULT_PRIORITY_REGISTRY_CONFIG,
    );
    expect(parsePriorityRegistryConfig({})).toEqual({
      priorityMode: 'merged',
      registeredGamesSyncMode: 'verified_and_override',
      suppressedAppNames: [],
      stubMinDwellMs: 8_500,
      priorityKeepaliveMs: 30_000,
    });
  });

  it('sanitizes, deduplicates case-insensitively, and caps suppressedAppNames', () => {
    const parsed = PriorityRegistryConfigSchema.parse({
      priorityMode: 'top_priority',
      suppressedAppNames: [
        '  Freebuff  ',
        '',
        '   ',
        'freebuff',
        'Visual Studio Code',
        'VISUAL STUDIO CODE',
      ],
    });

    expect(parsed.priorityMode).toBe('top_priority');
    expect(parsed.suppressedAppNames).toEqual(['Freebuff', 'Visual Studio Code']);

    const many = Array.from({ length: MAX_SUPPRESSED_APPS + 10 }, (_, i) => `App ${i}`);
    const capped = PriorityRegistryConfigSchema.parse({ suppressedAppNames: many });
    expect(capped.suppressedAppNames).toHaveLength(MAX_SUPPRESSED_APPS);
  });

  it('falls back to defaults on invalid enum or out-of-range timing values', () => {
    const invalid = parsePriorityRegistryConfig({
      priorityMode: 'invalid_mode',
      stubMinDwellMs: 500,
    });
    expect(invalid).toEqual(DEFAULT_PRIORITY_REGISTRY_CONFIG);
  });

  it('enforces CanonicalRunningGame invariants for Discord gamesSeen ingestion', () => {
    const valid = CanonicalRunningGameSchema.safeParse({
      id: '356875221078245376',
      name: 'VALORANT',
      exeName: 'valorant-win64-shipping.exe',
      exePath: 'c:/games/356875221078245376/shooter/binaries/win64/valorant-win64-shipping.exe',
      cmdLine: '"c:\\\\games\\\\356875221078245376\\\\shooter\\\\binaries\\\\win64\\\\valorant-win64-shipping.exe"',
      processName: 'VALORANT',
      pid: 912345,
      pidPath: [912345],
      hidden: false,
      isLauncher: false,
      elevated: false,
      sandboxed: false,
      start: 1766200000000,
      lastFocused: 1766200000,
      verified: true,
    });
    expect(valid.success).toBe(true);

    // Reject Windows backslashes or uppercase in exePath
    const badPath = CanonicalRunningGameSchema.safeParse({
      ...(valid.success ? valid.data : {}),
      exePath: 'C:\\\\Games\\\\VALORANT.exe',
    });
    expect(badPath.success).toBe(false);

    // Reject hidden: true or isLauncher: true
    const hiddenGame = CanonicalRunningGameSchema.safeParse({
      ...(valid.success ? valid.data : {}),
      hidden: true,
    });
    expect(hiddenGame.success).toBe(false);
  });

  it('validates diagnostic schemas for Live Signal Inspector', () => {
    const hookStatus = BridgeStoreHookStatusSchema.parse({
      connected: true,
      hookedStores: [
        'LocalActivityStore.getActivities',
        'LocalActivityStore.getPrimaryActivity',
        'SelfPresenceStore.getActivities',
        'PresenceStore.getActivities',
        'RunningGameStore',
      ],
      missingStores: [],
      priorityMode: 'top_priority',
      updatedAtMs: 1766200005000,
    });
    expect(hookStatus.hookedStores).toHaveLength(5);

    const syncResult = RegisteredGamesSyncResultSchema.parse({
      appId: '356875221078245376',
      gameName: 'VALORANT',
      engine: 'engine-b',
      status: 'persisted_verified',
      exePath: 'c:/games/356875221078245376/win64/valorant.exe',
      verified: true,
      timestampMs: 1766200005500,
    });
    expect(syncResult.status).toBe('persisted_verified');
  });
});
