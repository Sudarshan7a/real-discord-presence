import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DetectableCatalogService,
  resolveDetectableExecutable,
  sanitizeRelativeExePath,
  tokenizeArguments,
} from '../detectable-catalog';
import type { DetectableApplication } from '../priority-registry-types';

const tempDirs: string[] = [];

async function makeTempCachePath(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gpe-detectable-'));
  tempDirs.push(dir);
  return path.join(dir, 'discord-detectable.json');
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })),
  );
});

describe('sanitizeRelativeExePath', () => {
  it('normalizes valid nested Windows relative paths', () => {
    expect(sanitizeRelativeExePath('Win64\\CS2.EXE')).toEqual({
      relPath: 'win64/cs2.exe',
      exeName: 'cs2.exe',
    });
  });

  it('rejects path traversal, absolute drives, UNC paths, reserved names, and non-exe targets', () => {
    const badPaths = [
      '../cmd.exe',
      'win64/../../evil.exe',
      'C:\\Windows\\System32\\cmd.exe',
      '/etc/passwd.exe',
      '\\\\server\\share\\game.exe',
      'win64/con.exe',
      'win64/aux.exe',
      'win64/game.dll',
      'win64/game.exe\0.txt',
      'win64/game?.exe',
    ];
    for (const p of badPaths) {
      expect(sanitizeRelativeExePath(p), `expected reject for ${p}`).toBeNull();
    }
  });
});

describe('tokenizeArguments', () => {
  it('handles quoted and unquoted flags cleanly', () => {
    expect(tokenizeArguments('-launch_product=valorant -region "ap"')).toEqual([
      '-launch_product=valorant',
      '-region',
      'ap',
    ]);
    expect(tokenizeArguments("-game 'cs go' --steam")).toEqual([
      '-game',
      'cs go',
      '--steam',
    ]);
  });
});

describe('resolveDetectableExecutable', () => {
  const catalog = new Map<string, DetectableApplication>([
    [
      '111111111111111111',
      {
        id: '111111111111111111',
        name: 'Counter-Strike 2',
        executables: [
          { os: 'darwin', name: 'cs2.app', is_launcher: false },
          { os: 'win32', name: 'launcher/cs2_launcher.exe', is_launcher: true },
          { os: 'win32', name: 'win64/cs2_arg.exe', is_launcher: false, arguments: '-steam' },
          { os: 'win32', name: 'game\\bin\\win64\\cs2.exe', is_launcher: false },
        ],
      },
    ],
    [
      '222222222222222222',
      {
        id: '222222222222222222',
        name: 'Arg Only Title',
        executables: [
          { os: 'win32', name: 'bin/client.exe', is_launcher: false, arguments: '-mode "online"' },
        ],
      },
    ],
    [
      '333333333333333333',
      {
        id: '333333333333333333',
        name: 'Marathon',
        executables: [],
      },
    ],
  ]);

  it('filters darwin/launchers and prefers argument-free win32 executables', () => {
    const resolved = resolveDetectableExecutable('111111111111111111', 'CS2', catalog);
    expect(resolved).toEqual({
      appId: '111111111111111111',
      canonicalName: 'Counter-Strike 2',
      relPath: 'game/bin/win64/cs2.exe',
      exeName: 'cs2.exe',
      arguments: [],
      verified: true,
    });
  });

  it('falls back to argument-requiring win32 executable when no arg-free option exists', () => {
    const resolved = resolveDetectableExecutable('222222222222222222', 'Arg Only', catalog);
    expect(resolved.verified).toBe(true);
    expect(resolved.relPath).toBe('bin/client.exe');
    expect(resolved.arguments).toEqual(['-mode', 'online']);
  });

  it('returns deterministic unverified fallback for executables: [] titles', () => {
    const resolved = resolveDetectableExecutable('333333333333333333', 'Marathon', catalog);
    expect(resolved).toEqual({
      appId: '333333333333333333',
      canonicalName: 'Marathon',
      relPath: 'marathon/marathon.exe',
      exeName: 'marathon.exe',
      arguments: [],
      verified: false,
    });
  });
});

describe('DetectableCatalogService', () => {
  it('fetches, persists ETag cache, handles 304, and degrades to snapshot offline', async () => {
    const cacheFilePath = await makeTempCachePath();
    let clock = 1_766_200_000_000;

    const snapshotApps: DetectableApplication[] = [
      {
        id: '356875221078245376',
        name: 'VALORANT',
        executables: [
          {
            os: 'win32',
            name: 'shooter/binaries/win64/valorant-win64-shipping.exe',
            is_launcher: false,
          },
        ],
      },
    ];

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            { id: 'bad-id', name: 'Corrupt Entry' }, // Should be skipped cleanly
            {
              id: '444444444444444444',
              name: 'Genshin Impact',
              executables: [{ os: 'win32', name: 'GenshinImpact.exe', is_launcher: false }],
            },
          ]),
          { status: 200, headers: { etag: '"v1-etag"' } },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
      .mockRejectedValueOnce(new Error('ECONNREFUSED'));

    const service = new DetectableCatalogService({
      cacheFilePath,
      snapshotApps,
      fetchImpl: fetchMock,
      nowMs: () => clock,
      cacheTtlMs: 60_000,
    });

    // 1. Initial network fetch merges snapshot + network and skips corrupt entries
    const first = await service.initialize();
    expect(first.source).toBe('network');
    expect(service.resolve('444444444444444444', 'Genshin').relPath).toBe('genshinimpact.exe');
    expect(service.resolve('356875221078245376', 'VALORANT').verified).toBe(true);

    // 2. Within TTL returns cached without calling fetch again
    const cached = await service.refresh(false);
    expect(cached.source).toBe('cache');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 3. Past TTL sends If-None-Match and handles 304 Not Modified
    clock += 120_000;
    const notMod = await service.refresh(false);
    expect(notMod.source).toBe('not_modified');
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({ 'If-None-Match': '"v1-etag"' }),
      }),
    );

    // 4. Network failure falls back gracefully without throwing
    clock += 120_000;
    const offline = await service.refresh(false);
    expect(offline.source).toBe('cache');
    expect(offline.error).toContain('ECONNREFUSED');
  });
});
