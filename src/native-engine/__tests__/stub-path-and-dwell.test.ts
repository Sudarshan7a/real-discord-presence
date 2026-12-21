import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assertPathInsideRoot,
  planStubStagingTarget,
  touchAndPruneStubCacheLru,
} from '../stub-path-planner';
import { StubDwellGuard, type ManagedStubProcess } from '../stub-dwell-guard';

const tempDirs: string[] = [];

async function makeTempRoot(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gpe-stub-cache-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(
    tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })),
  );
});

describe('stub-path-planner', () => {
  it('plans nested relative-suffix paths inside <cacheRoot>/<appId>/<relPath>', async () => {
    const root = await makeTempRoot();
    const plan = planStubStagingTarget(root, {
      appId: '356875221078245376',
      canonicalName: 'VALORANT',
      relPath: 'shooter/binaries/win64/valorant-win64-shipping.exe',
      exeName: 'valorant-win64-shipping.exe',
      arguments: ['-launch_product=valorant'],
      verified: true,
    });

    expect(plan.targetExePath).toBe(
      path.join(
        path.resolve(root),
        '356875221078245376',
        'shooter',
        'binaries',
        'win64',
        'valorant-win64-shipping.exe',
      ),
    );
    expect(plan.peVersionInfo.productName).toBe('VALORANT');
    expect(plan.peVersionInfo.originalFilename).toBe('valorant-win64-shipping.exe');
    expect(plan.arguments).toEqual(['-launch_product=valorant']);
  });

  it('blocks path traversal and sibling-prefix escapes', async () => {
    const root = await makeTempRoot();
    expect(() => assertPathInsideRoot(root, `${root}-escape/evil.exe`)).toThrow();
    expect(() =>
      planStubStagingTarget(root, {
        appId: '356875221078245376',
        canonicalName: 'Evil',
        relPath: '../../evil.exe',
        exeName: 'evil.exe',
        arguments: [],
        verified: false,
      }),
    ).toThrow();
  });

  it('prunes oldest game directories past the LRU cap while keeping the active appId', async () => {
    const root = await makeTempRoot();
    const ids = [
      '100000000000000001',
      '100000000000000002',
      '100000000000000003',
      '100000000000000004',
    ];

    for (let i = 0; i < ids.length; i++) {
      const dir = path.join(root, ids[i]!);
      await fs.mkdir(path.join(dir, 'win64'), { recursive: true });
      const t = new Date(1_766_000_000_000 + i * 10_000);
      await fs.utimes(dir, t, t);
    }

    // Active is the oldest id; cap at 2 -> id[1] and id[2] should be pruned before id[0]
    const evicted = await touchAndPruneStubCacheLru(root, ids[0]!, 2);
    expect(evicted).toEqual([ids[1], ids[2]]);

    const remaining = (await fs.readdir(root)).sort();
    expect(remaining).toEqual([ids[0], ids[3]]);
  });
});

describe('StubDwellGuard', () => {
  it('defers termination until minDwellMs elapses for verified stubs', async () => {
    vi.useFakeTimers();
    let now = 10_000;
    const terminate = vi.fn();

    const guard = new StubDwellGuard({
      minDwellMs: 8_500,
      nowMs: () => now,
    });

    const stub: ManagedStubProcess = {
      appId: '356875221078245376',
      pid: 4242,
      startedAtMs: 10_000,
      verified: true,
      terminate,
    };

    now = 12_000; // 2s elapsed -> 6.5s remaining
    const res = await guard.releaseStub(stub, { allowDwell: true });
    expect(res).toBe('scheduled_dwell');
    expect(terminate).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(6_499);
    expect(terminate).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(terminate).toHaveBeenCalledTimes(1);
    expect(guard.lingeringCount).toBe(0);
  });

  it('terminates immediately when allowDwell is false, unverified, or anti-cheat kill triggers', async () => {
    vi.useFakeTimers();
    const now = 50_000;
    const terminateUnverified = vi.fn();
    const terminateLingering = vi.fn();

    const guard = new StubDwellGuard({
      minDwellMs: 8_500,
      nowMs: () => now,
    });

    const unverified: ManagedStubProcess = {
      appId: '222222222222222222',
      pid: 1001,
      startedAtMs: now,
      verified: false,
      terminate: terminateUnverified,
    };
    expect(await guard.releaseStub(unverified, { allowDwell: true })).toBe(
      'terminated_now',
    );
    expect(terminateUnverified).toHaveBeenCalledTimes(1);

    const lingering: ManagedStubProcess = {
      appId: '356875221078245376',
      pid: 1002,
      startedAtMs: now,
      verified: true,
      terminate: terminateLingering,
    };
    expect(await guard.releaseStub(lingering, { allowDwell: true })).toBe(
      'scheduled_dwell',
    );

    const killed = await guard.terminateAllImmediately();
    expect(killed).toBe(1);
    expect(terminateLingering).toHaveBeenCalledTimes(1);
    expect(guard.lingeringCount).toBe(0);
  });
});
