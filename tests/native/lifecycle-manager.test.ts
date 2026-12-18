import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActivityLifecycleManager } from '../../src/core/activity-lifecycle-manager';
import type { NativeDetectionDriver } from '../../src/core/native-detection-driver';
import {
  DriverModeSchema,
  GameLaunchDescriptorSchema,
  type ActiveEngineId,
  type DriverStatus,
  type GameLaunchDescriptor,
  type RpcActivityFrame,
} from '../../src/shared/native-driver-schema';

function makeGame(packId: string, appId: string, name: string): GameLaunchDescriptor {
  return GameLaunchDescriptorSchema.parse({
    packId,
    applicationId: appId,
    name,
    exeName: `${packId}.exe`,
    relativePath: `${packId}.exe`,
  });
}

function createMockDriver(
  id: ActiveEngineId,
  pidToReturn: number | null,
  timeline: string[],
  opts: { available?: boolean; failStart?: boolean } = {}
): NativeDetectionDriver {
  let active = false;
  const available = opts.available ?? true;
  return {
    id,
    isAvailable: () => available,
    start: vi.fn(async (game: GameLaunchDescriptor) => {
      timeline.push(`${id}:start:${game.packId}`);
      if (opts.failStart) throw new Error(`${id} spawn failure`);
      active = true;
      return { pid: pidToReturn };
    }),
    updateRpc: vi.fn(async (rpc: RpcActivityFrame | null) => {
      timeline.push(`${id}:updateRpc:${rpc?.details ?? 'null'}`);
    }),
    stop: vi.fn(async () => {
      if (active) timeline.push(`${id}:stop`);
      active = false;
    }),
    getStatus: (): DriverStatus => ({
      engineId: id,
      available,
      connected: available,
      active,
      pid: active ? pidToReturn : null,
      stagedExePath: null,
      port: id === 'console_bridge' ? 23210 : null,
      detail: null,
    }),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Phase N1: NativeDetectionDriver & ActivityLifecycleManager', () => {
  it('validates schemas and runs clean A -> B -> C -> Stop transitions with settle gap', async () => {
    expect(DriverModeSchema.options).toEqual(['auto', 'console_bridge', 'win32_stub', 'ipc_only']);
    const timeline: string[] = [];
    const stubDriver = createMockDriver('win32_stub', 4201, timeline);
    const ignoredPids: Array<number | null> = [];
    const boundPids: Array<number | null> = [];
    const boundApps: string[] = [];

    const mgr = new ActivityLifecycleManager({
      drivers: [stubDriver],
      presence: {
        setBoundPid: (pid) => boundPids.push(pid),
        clearActivity: async () => { timeline.push('presence:clear'); },
        bindApplication: async (appId, pid) => { boundApps.push(`${appId}:${pid}`); },
      },
      processWatcher: { setIgnoredPid: (pid) => ignoredPids.push(pid) },
      settleGapMs: 25,
    });

    const gA = makeGame('genshin-impact', '762434991303950386', 'Genshin Impact');
    const gB = makeGame('cyberpunk-2077', '787443973538971748', 'Cyberpunk 2077');
    const gC = makeGame('rocket-league', '356877880938070016', 'Rocket League');

    await mgr.startGame(gA, { applicationId: gA.applicationId, type: 0, statusDisplayType: 0, details: 'A' });
    const t0 = performance.now();
    await mgr.switchGame(gB, { applicationId: gB.applicationId, type: 0, statusDisplayType: 0, details: 'B' });
    expect(performance.now() - t0).toBeGreaterThanOrEqual(20);
    await mgr.switchGame(gC, { applicationId: gC.applicationId, type: 0, statusDisplayType: 0, details: 'C' });
    const stopped = await mgr.stopSession();

    expect(stopped.status).toBe('stopped');
    expect(stopped.activeGame).toBeNull();
    expect(ignoredPids).toEqual([4201, null, 4201, null, 4201, null]);
    expect(boundPids).toEqual([4201, null, 4201, null, 4201, null]);
    expect(boundApps).toEqual([`${gA.applicationId}:4201`, `${gB.applicationId}:4201`, `${gC.applicationId}:4201`]);
    expect(timeline).toEqual([
      'win32_stub:start:genshin-impact',
      'presence:clear', 'win32_stub:stop', 'win32_stub:start:cyberpunk-2077',
      'presence:clear', 'win32_stub:stop', 'win32_stub:start:rocket-league',
      'presence:clear', 'win32_stub:stop',
    ]);
  });

  it('serializes rapid double-clicks and concurrent switches without overlapping stubs', async () => {
    const timeline: string[] = [];
    let concurrent = 0;
    let maxConcurrent = 0;
    const asyncStub: NativeDetectionDriver = {
      id: 'win32_stub',
      isAvailable: () => true,
      start: async (game) => {
        concurrent++;
        maxConcurrent = Math.max(maxConcurrent, concurrent);
        await new Promise((r) => setTimeout(r, 10));
        timeline.push(`start:${game.packId}`);
        concurrent--;
        return { pid: 5500 };
      },
      updateRpc: async (rpc) => { timeline.push(`rpc:${rpc?.details ?? 'none'}`); },
      stop: async () => { timeline.push('stop'); },
      getStatus: () => ({
        engineId: 'win32_stub', available: true, connected: true, active: true,
        pid: 5500, stagedExePath: null, port: null, detail: null,
      }),
    };

    const mgr = new ActivityLifecycleManager({
      drivers: [asyncStub],
      presence: { setBoundPid: vi.fn(), clearActivity: vi.fn(async () => {}) },
      processWatcher: { setIgnoredPid: vi.fn() },
      settleGapMs: 0,
    });
    const gA = makeGame('genshin-impact', '762434991303950386', 'Genshin Impact');
    const gB = makeGame('zenless-zone-zero', '1257819671114289184', 'Zenless Zone Zero');

    await Promise.all([
      mgr.startGame(gA, { applicationId: gA.applicationId, type: 0, statusDisplayType: 0, details: 'First' }),
      mgr.startGame(gA, { applicationId: gA.applicationId, type: 0, statusDisplayType: 0, details: 'DoubleClick' }),
      mgr.startGame(gB, { applicationId: gB.applicationId, type: 0, statusDisplayType: 0, details: 'SwitchB' }),
    ]);

    expect(maxConcurrent).toBe(1);
    expect(timeline).toEqual(['start:genshin-impact', 'rpc:DoubleClick', 'stop', 'start:zenless-zone-zero']);
    expect(mgr.getSnapshot().activeGame?.packId).toBe('zenless-zone-zero');
  });

  it('handles real-game takeover, self-detection ignore, history timer, error rollback, and shutdown', async () => {
    vi.useFakeTimers();
    const logs: string[] = [];
    const stubDriver = createMockDriver('win32_stub', 7777, []);
    const ignoredPids: Array<number | null> = [];
    const boundPids: Array<number | null> = [];
    const mgr = new ActivityLifecycleManager({
      drivers: [stubDriver],
      presence: { setBoundPid: (p) => boundPids.push(p), clearActivity: async () => {} },
      processWatcher: { setIgnoredPid: (p) => ignoredPids.push(p) },
      logger: { info: (_c, m) => logs.push(m), warn: (_c, m) => logs.push(m), error: (_c, m) => logs.push(m) },
      settleGapMs: 0,
      historyEligibleMs: 120_000,
    });

    const gA = makeGame('genshin-impact', '762434991303950386', 'Genshin Impact');
    await mgr.startGame(gA, null);
    expect(mgr.getSnapshot().historyEligible).toBe(false);
    vi.advanceTimersByTime(120_000);
    expect(mgr.getSnapshot().historyEligible).toBe(true);

    await mgr.onRealGameDetected(7777, 'genshin-impact');
    expect(mgr.getSnapshot().status).toBe('active');

    await mgr.onRealGameDetected(8888, 'genshin-impact');
    const yielded = mgr.getSnapshot();
    expect(yielded.status).toBe('yielded');
    expect(yielded.pid).toBe(8888);
    expect(yielded.blockReason).toBe('REAL_GAME_RUNNING');
    expect(logs.some((m) => m.includes('native:yielded_to_real_game'))).toBe(true);
    expect(ignoredPids.at(-1)).toBeNull();
    expect(boundPids.at(-1)).toBe(8888);

    await mgr.shutdown();
    expect(mgr.getSnapshot().status).toBe('stopped');
    await expect(mgr.startGame(gA, null)).rejects.toThrow(/shut down/i);
  });

  it('cleans up bindings if driver.start fails', async () => {
    const failing = createMockDriver('win32_stub', 1234, [], { failStart: true });
    const ignored: Array<number | null> = [];
    const bound: Array<number | null> = [];
    const mgr = new ActivityLifecycleManager({
      drivers: [failing],
      presence: { setBoundPid: (p) => bound.push(p), clearActivity: async () => {} },
      processWatcher: { setIgnoredPid: (p) => ignored.push(p) },
      settleGapMs: 0,
    });
    const gA = makeGame('cyberpunk-2077', '787443973538971748', 'Cyberpunk 2077');
    await expect(mgr.startGame(gA, null)).rejects.toThrow('win32_stub spawn failure');
    expect(mgr.getSnapshot().status).toBe('error');
    expect(ignored).toEqual([null]);
    expect(bound).toEqual([null]);
  });
});
