import { describe, expect, it } from 'vitest';
import {
  addSuppressedAppName,
  formatPidSourceBadge,
  formatRegisteredGamesBadge,
  formatStoreHooksBadge,
  removeSuppressedAppName,
} from '../priority-registry-formatters';

describe('priority-registry-formatters', () => {
  it('adds and removes suppressed app names case-insensitively without duplicates', () => {
    let list = addSuppressedAppName([], '  Freebuff ');
    list = addSuppressedAppName(list, 'freebuff');
    list = addSuppressedAppName(list, 'Visual Studio Code');
    expect(list).toEqual(['Freebuff', 'Visual Studio Code']);

    list = removeSuppressedAppName(list, 'FREEBUFF');
    expect(list).toEqual(['Visual Studio Code']);
  });

  it('formats 5/5 healthy hooks vs degraded Discord store renames', () => {
    expect(formatStoreHooksBadge(null).tone).toBe('muted');

    const healthy = formatStoreHooksBadge({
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
      updatedAtMs: 1_766_200_000_000,
    });
    expect(healthy.label).toBe('5/5 Hooked');
    expect(healthy.tone).toBe('ok');

    const degraded = formatStoreHooksBadge({
      connected: true,
      hookedStores: ['LocalActivityStore.getActivities', 'RunningGameStore'],
      missingStores: [
        'LocalActivityStore.getPrimaryActivity',
        'SelfPresenceStore.getActivities',
        'PresenceStore.getActivities',
      ],
      priorityMode: 'top_priority',
      updatedAtMs: 1_766_200_000_000,
    });
    expect(degraded.label).toBe('2/5 Degraded');
    expect(degraded.tone).toBe('warn');
    expect(degraded.detail).toContain('SelfPresenceStore.getActivities');
  });

  it('formats PID source and Registered Games sync statuses accurately', () => {
    expect(formatPidSourceBadge('engine-b', 915001)).toEqual({
      label: 'PID 915001',
      detail: 'Engine B Synthetic PID',
      tone: 'ok',
    });

    const overrideRes = formatRegisteredGamesBadge({
      appId: '1400000000000000001',
      gameName: 'Marathon',
      engine: 'engine-b',
      status: 'persisted_override',
      verified: false,
      timestampMs: 1_766_200_000_000,
    });
    expect(overrideRes.label).toBe('Persisted (Override)');
    expect(overrideRes.tone).toBe('ok');
  });
});
