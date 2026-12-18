import { afterEach, describe, expect, it, vi } from 'vitest';
import { PackRegistry } from '../../src/core/pack-registry';
import { PriorityArbitrator } from '../../src/core/priority-arbitrator';
import { ProcessWatcher } from '../../src/core/process-watcher';
import type { GameActivityPack } from '../../src/shared/pack-schema';
import type { SanitizedActivityPayload } from '../../src/shared/types';

function makeTestPack(overrides: Partial<GameActivityPack> = {}): GameActivityPack {
  return {
    packVersion: '3.0.0',
    gameId: 'cs2',
    title: 'Counter-Strike 2',
    aliases: { short: ['CS2'] },
    discordAppId: '1247227126416146462',
    executables: ['cs2.exe'],
    nativeRpcPolicy: { hasNativeRpc: false, defaultYieldToNative: true, missingFields: [] },
    antiCheat: { name: 'VAC', kernelLevel: false, warnings: [] },
    primaryCluster: 'A_LOCAL_API',
    activities: [
      {
        id: 'premier',
        category: 'multiplayer',
        label: 'Premier',
        detailsTemplate: 'Premier · {{map}}',
        stateTemplate: 'Score {{score}}',
        statusDisplayType: 2,
        socialPillars: ['Flex', 'LFG'],
        slots: {
          map: { id: 'map', label: 'Map', options: ['Mirage', 'Inferno'], defaultValue: 'Mirage' },
          score: { id: 'score', label: 'Score', options: ['0-0'], defaultValue: '0-0' },
        },
        timestampPolicy: 'activity',
        assets: { largeImage: 'cs2_logo' },
      },
      {
        id: 'lobby',
        category: 'social',
        label: 'In Lobby',
        detailsTemplate: 'In Lobby',
        stateTemplate: 'Queuing',
        statusDisplayType: 0,
        socialPillars: ['LFG'],
        slots: {},
        timestampPolicy: 'session',
        assets: { largeImage: 'cs2_logo' },
      },
    ],
    sessionFlows: [],
    ...overrides,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('PriorityArbitrator & ProcessWatcher', () => {
  it('enforces priority order (A > B > C > D > Fallback), Tier D 2-tick confirm, and Tier B 2s burst merge', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));

    const published: SanitizedActivityPayload[] = [];
    const arb = new PriorityArbitrator({
      tierBBurstMs: 2000,
      onPublishIpc: (p) => {
        published.push(p);
      },
    });

    const pack = makeTestPack();
    arb.attachGame(pack, { activityId: 'lobby' });
    expect(arb.getSnapshot().activePriority).toBe('SESSION_FLOW_FALLBACK');
    expect(published).toHaveLength(1);

    // Tier D requires 2 consecutive identical ticks
    arb.submitDetection({
      gameId: 'cs2',
      cluster: 'D_PASSIVE_OCR',
      priority: 'DETECTOR_TIER_D',
      activityId: 'premier',
      slots: { map: 'Mirage', score: '1-0' },
      confidence: 0.8,
      detectedAt: Date.now(),
      sourceLabel: 'Vision',
    });
    expect(arb.getSnapshot().activePriority).toBe('SESSION_FLOW_FALLBACK');

    arb.submitDetection({
      gameId: 'cs2',
      cluster: 'D_PASSIVE_OCR',
      priority: 'DETECTOR_TIER_D',
      activityId: 'premier',
      slots: { map: 'Mirage', score: '1-0' },
      confidence: 0.85,
      detectedAt: Date.now(),
      sourceLabel: 'Vision',
    });
    expect(arb.getSnapshot().activePriority).toBe('DETECTOR_TIER_D');

    // Tier C overrides Tier D
    arb.submitDetection({
      gameId: 'cs2',
      cluster: 'C_WINDOW_MOD',
      priority: 'DETECTOR_TIER_C',
      activityId: 'premier',
      slots: { map: 'Inferno', score: '3-2' },
      confidence: 0.75,
      detectedAt: Date.now(),
      sourceLabel: 'Window',
    });
    expect(arb.getSnapshot().activePriority).toBe('DETECTOR_TIER_C');

    // Tier B merges rapid 2s bursts before promoting
    arb.submitDetection({
      gameId: 'cs2',
      cluster: 'B_LOG_TAIL',
      priority: 'DETECTOR_TIER_B',
      activityId: 'premier',
      slots: { map: 'Inferno', score: '5-2' },
      confidence: 0.9,
      detectedAt: Date.now(),
      sourceLabel: 'LogTail',
    });
    arb.submitDetection({
      gameId: 'cs2',
      cluster: 'B_LOG_TAIL',
      priority: 'DETECTOR_TIER_B',
      activityId: 'premier',
      slots: { map: 'Inferno', score: '6-2' },
      confidence: 0.9,
      detectedAt: Date.now(),
      sourceLabel: 'LogTail',
    });
    expect(arb.getSnapshot().activePriority).toBe('DETECTOR_TIER_C');

    await vi.advanceTimersByTimeAsync(2000);
    expect(arb.getSnapshot().activePriority).toBe('DETECTOR_TIER_B');
    expect(arb.getSnapshot().currentState?.slots.score).toBe('6-2');

    // Tier A overrides Tier B immediately
    arb.submitDetection({
      gameId: 'cs2',
      cluster: 'A_LOCAL_API',
      priority: 'DETECTOR_TIER_A',
      activityId: 'premier',
      slots: { map: 'Mirage', score: '12-10' },
      confidence: 1,
      detectedAt: Date.now(),
      sourceLabel: 'GSI',
    });
    expect(arb.getSnapshot().activePriority).toBe('DETECTOR_TIER_A');

    // Trailing 15s coalescer delivers final Tier A state after cooldown
    await vi.advanceTimersByTimeAsync(15_000);
    expect(published[published.length - 1]?.state).toBe('Score 12-10');
    arb.dispose();
  });

  it('honors MANUAL_LOCK suggestion flow, NATIVE_YIELD clear, 90s grace freeze, and split timers', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T12:00:00Z'));

    let clearedCount = 0;
    const published: SanitizedActivityPayload[] = [];
    const arb = new PriorityArbitrator({
      graceWindowMs: 90_000,
      coalesceMs: 15_000,
      onPublishIpc: (p) => {
        published.push(p);
      },
      onClearIpc: () => {
        clearedCount++;
      },
    });

    const pack = makeTestPack();
    arb.attachGame(pack, { activityId: 'lobby' });
    const sessionStart = arb.getSnapshot().sessionStartedAtMs;

    await vi.advanceTimersByTimeAsync(16_000);
    arb.submitDetection({
      gameId: 'cs2',
      cluster: 'A_LOCAL_API',
      priority: 'DETECTOR_TIER_A',
      activityId: 'premier',
      slots: { map: 'Mirage', score: '1-0' },
      confidence: 1,
      detectedAt: Date.now(),
      sourceLabel: 'GSI',
    });
    const premierActivityStart = arb.getSnapshot().activityStartedAtMs!;
    expect(arb.getSnapshot().sessionStartedAtMs).toBe(sessionStart);
    expect(premierActivityStart).toBeGreaterThan(sessionStart!);

    // Updating slot within same activityId preserves activityStartedAtMs
    await vi.advanceTimersByTimeAsync(16_000);
    arb.submitDetection({
      gameId: 'cs2',
      cluster: 'A_LOCAL_API',
      priority: 'DETECTOR_TIER_A',
      activityId: 'premier',
      slots: { map: 'Mirage', score: '2-0' },
      confidence: 1,
      detectedAt: Date.now(),
      sourceLabel: 'GSI',
    });
    expect(arb.getSnapshot().activityStartedAtMs).toBe(premierActivityStart);

    // 90s focus-loss grace freezes committed Tier A state until TTL expires
    arb.handleFocusChange(false);
    await vi.advanceTimersByTimeAsync(45_000);
    expect(arb.getSnapshot().activePriority).toBe('DETECTOR_TIER_A');
    await vi.advanceTimersByTimeAsync(46_000);
    expect(arb.getSnapshot().activePriority).toBe('SESSION_FLOW_FALLBACK');

    // MANUAL_LOCK blocks overwrites and exposes pendingSuggestion
    arb.setManualLock(true);
    arb.submitDetection({
      gameId: 'cs2',
      cluster: 'A_LOCAL_API',
      priority: 'DETECTOR_TIER_A',
      activityId: 'premier',
      slots: { map: 'Inferno', score: '8-8' },
      confidence: 1,
      detectedAt: Date.now(),
      sourceLabel: 'GSI',
    });
    expect(arb.getSnapshot().activePriority).toBe('MANUAL_LOCK');
    expect(arb.getSnapshot().pendingSuggestion?.slots.map).toBe('Inferno');

    arb.applyPendingSuggestion();
    expect(arb.getSnapshot().currentState?.slots.map).toBe('Inferno');
    expect(arb.getSnapshot().pendingSuggestion).toBeNull();

    // NATIVE_YIELD clears custom IPC
    arb.setYieldToNative(true);
    expect(arb.getSnapshot().activePriority).toBe('NATIVE_YIELD');
    expect(clearedCount).toBeGreaterThanOrEqual(1);
    arb.dispose();
  });

  it('matches focused process executables and surfaces elevationMismatch in ProcessWatcher', async () => {
    const registry = new PackRegistry({ curatedPacks: [makeTestPack()] });
    const watcher = new ProcessWatcher(registry, async () => ({
      processes: [
        { exeName: 'cs2.exe', pid: 4242, windowTitle: 'Counter-Strike 2', isFocused: true },
      ],
      elevationMismatch: true,
    }));

    const snap = await watcher.pollOnce();
    expect(snap.matchedPack?.pack.gameId).toBe('cs2');
    expect(snap.foreground?.pid).toBe(4242);
    expect(snap.elevationMismatch).toBe(true);
  });

  it('applies ManualActivityOverrides (URLs, buttons, artwork, party, countdown) while honoring soloLocked', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-18T10:00:00Z'));

    const published: SanitizedActivityPayload[] = [];
    const arb = new PriorityArbitrator({
      onPublishIpc: (p) => {
        published.push(p);
      },
    });

    const pack = makeTestPack({
      activities: [
        {
          id: 'raid',
          category: 'endgame',
          label: 'Raid',
          detailsTemplate: 'Raid · {{difficulty}}',
          stateTemplate: 'Boss Run',
          statusDisplayType: 0,
          socialPillars: ['Flex'],
          slots: {
            difficulty: {
              id: 'difficulty',
              label: 'Difficulty',
              options: ['Normal', 'Solo Dire'],
              defaultValue: 'Normal',
            },
          },
          party: { defaultCurrent: 1, max: 4, soloRequiredOptions: ['Solo Dire'] },
          timestampPolicy: 'activity',
          assets: { largeImage: 'cs2_logo' },
        },
      ],
    });

    arb.attachGame(pack);
    const snap = arb.setManualActivity('raid', { difficulty: 'Normal' }, true, {
      statusDisplayType: 2,
      detailsUrl: 'https://example.com/details',
      stateUrl: 'https://example.com/state',
      largeImageOverride: 'https://cdn.example.com/anim.webp',
      largeUrl: 'https://example.com/large',
      smallImageOverride: 'pc',
      smallUrl: 'https://example.com/small',
      partySize: [3, 5],
      buttons: [
        { label: 'Join Lobby', url: 'https://example.com/join' },
        { label: 'Invalid HTTP', url: 'http://insecure.example.com' },
      ],
      timerMode: 'countdown',
      countdownSeconds: 900,
    });

    expect(snap.committedPayload?.status_display_type).toBe(2);
    expect(snap.committedPayload?.details_url).toBe('https://example.com/details');
    expect(snap.committedPayload?.state_url).toBe('https://example.com/state');
    expect(snap.committedPayload?.assets?.large_image).toBe('https://cdn.example.com/anim.webp');
    expect(snap.committedPayload?.assets?.large_url).toBe('https://example.com/large');
    expect(snap.committedPayload?.assets?.small_image).toBe('pc');
    expect(snap.committedPayload?.assets?.small_url).toBe('https://example.com/small');
    expect(snap.committedPayload?.party?.size).toEqual([3, 5]);
    expect(snap.committedPayload?.buttons).toEqual([
      { label: 'Join Lobby', url: 'https://example.com/join' },
    ]);
    expect(snap.committedPayload?.timestamps?.end).toBe(Math.floor(Date.now() / 1000) + 900);

    const soloSnap = arb.setManualActivity('raid', { difficulty: 'Solo Dire' }, true, {
      partySize: [4, 4],
    });
    expect(soloSnap.soloLocked).toBe(true);
    expect(soloSnap.committedPayload?.party).toBeUndefined();
    arb.dispose();
  });
});
