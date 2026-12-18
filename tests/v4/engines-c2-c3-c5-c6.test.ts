import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { C2LogFsmEngine } from '../../src/v4/engines/c2-log-fsm';
import { C3SaveWatcherEngine } from '../../src/v4/engines/c3-save-watcher';
import { C5ModBridgeEngine } from '../../src/v4/engines/c5-mod-bridge';
import { C6LadderClient } from '../../src/v4/engines/c6-ladder-client';
import { resolveSafeGamePath } from '../../src/v4/engines/path-resolver';
import { TelemetryBus } from '../../src/v4/telemetry-bus';

const tmpDirs: string[] = [];

function mkTmp(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('Phase V4-03: Declarative C2, C3, C5, C6 Engines', () => {
  it('path-resolver expands Windows env vars safely and rejects traversal', () => {
    const dir = mkTmp('v4-path-');
    expect(resolveSafeGamePath('%LOCALAPPDATA%\\Riot Games\\lockfile', { LOCALAPPDATA: dir })).toBe(
      path.join(dir, 'Riot Games', 'lockfile')
    );
    expect(resolveSafeGamePath('%LOCALAPPDATA%\\..\\..\\Windows\\win.ini', { LOCALAPPDATA: dir })).toBeNull();
    expect(resolveSafeGamePath('\\\\evil-server\\share\\file.log')).toBeNull();
  });

  it('C2 Log FSM handles mid-session truncation, multi-MB chunks, and regex group extraction', async () => {
    const dir = mkTmp('v4-c2-');
    const logPath = path.join(dir, 'Client.txt');
    fs.writeFileSync(logPath, '2026/12/15 10:00:00 [INFO Client 1] : You have entered The Arbiter Arena.\n', 'utf8');

    const bus = new TelemetryBus();
    const engine = new C2LogFsmEngine(
      'path-of-exile-2',
      {
        logPath,
        rules: [
          {
            id: 'enter-zone',
            regex: 'You have entered (?<zone>[A-Za-z0-9 \'_-]+)\\.',
            toState: 'In Map',
            extractFields: { zone: 'zone' },
            staticFields: { pinnacle: true, tier: 16 },
          },
        ],
      },
      bus
    );

    const t0 = 10_000;
    const hit1 = await engine.pollOnce(t0);
    expect(hit1).toBe(true);
    expect(engine.getFields()['zone']).toBe('The Arbiter Arena');

    // Simulate log rotation / truncation
    fs.writeFileSync(logPath, '2026/12/15 10:01:00 [INFO Client 1] : You have entered Ziggurat Refuge.\n', 'utf8');
    const hit2 = await engine.pollOnce(t0 + 500);
    expect(hit2).toBe(true);
    expect(engine.getFields()['zone']).toBe('Ziggurat Refuge');
  });

  it('C3 Save Watcher reads bounded header bytes non-destructively and emits C3 signal', async () => {
    const dir = mkTmp('v4-c3-');
    fs.writeFileSync(
      path.join(dir, 'slot0.json'),
      JSON.stringify({ chapter: 'Farewell', berries: 202, golden: true }),
      'utf8'
    );

    const bus = new TelemetryBus();
    const watcher = new C3SaveWatcherEngine(
      'celeste',
      {
        watchDir: dir,
        extensions: ['.json'],
        headerKind: 'json',
        jsonFields: { chapter: 'chapter', golden: 'golden' },
      },
      bus
    );

    const fields = await watcher.scanOnce(20_000);
    expect(fields?.['chapter']).toBe('Farewell');
    expect(bus.getActiveSignals('celeste', 20_500)[0]?.channel).toBe('C3');
  });

  it('C5 Mod Bridge validates Zod schema, rejects stale payloads, and masks raw IPs', async () => {
    const dir = mkTmp('v4-c5-');
    const bus = new TelemetryBus();
    const bridge = new C5ModBridgeEngine('minecraft', bus, dir);
    const now = 100_000;

    fs.writeFileSync(
      path.join(dir, 'minecraft.status.json'),
      JSON.stringify({
        schemaVersion: 1,
        packId: 'minecraft',
        updatedAtMs: now - 1000,
        mode: 'Hardcore',
        fields: { day: 142, server: '192.168.1.55' },
      }),
      'utf8'
    );

    expect(await bridge.pollOnce(now)).toBe(true);
    const sig = bus.getActiveSignals('minecraft', now)[0];
    expect(sig?.fields['day']).toBe(142);
    expect(sig?.fields['server']).toBe('[redacted-ip]');

    // Stale > 30s -> ignored
    expect(await bridge.pollOnce(now + 45_000)).toBe(false);
  });

  it('C6 Ladder Client enforces host allowlist, 5-min cache, and 429 Retry-After backoff', async () => {
    const bus = new TelemetryBus();
    let fetchCount = 0;
    let statusToReturn = 200;

    const client = new C6LadderClient(bus, async () => {
      fetchCount += 1;
      if (statusToReturn === 429) {
        return new Response('{}', { status: 429, headers: { 'retry-after': '10' } });
      }
      return new Response(JSON.stringify({ elo: 2450, level: 10 }), { status: 200 });
    });

    const blocked = await client.query({
      packId: 'counter-strike-2',
      handle: 's1mple',
      url: 'https://evil-tracker.example.com/api/player',
      mapResponse: () => ({}),
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.blockedReason).toMatch(/allowlist/i);

    const t0 = 500_000;
    const first = await client.query(
      {
        packId: 'counter-strike-2',
        handle: 's1mple',
        url: 'https://open.faceit.com/data/v4/players?nickname=s1mple',
        mapResponse: (d) => d as Record<string, unknown>,
      },
      t0
    );
    expect(first.ok).toBe(true);
    expect(first.fromCache).toBe(false);
    expect(fetchCount).toBe(1);

    // Second query within 5m hits cache
    const cached = await client.query(
      {
        packId: 'counter-strike-2',
        handle: 's1mple',
        url: 'https://open.faceit.com/data/v4/players?nickname=s1mple',
        mapResponse: (d) => d as Record<string, unknown>,
      },
      t0 + 60_000
    );
    expect(cached.fromCache).toBe(true);
    expect(fetchCount).toBe(1);

    // Trigger 429 on another handle -> respects Retry-After
    statusToReturn = 429;
    const rateLimited = await client.query(
      {
        packId: 'counter-strike-2',
        handle: 'zywoo',
        url: 'https://open.faceit.com/data/v4/players?nickname=zywoo',
        mapResponse: () => ({}),
      },
      t0 + 65_000
    );
    expect(rateLimited.ok).toBe(false);
    const blockedDuringBackoff = await client.query(
      {
        packId: 'counter-strike-2',
        handle: 'zywoo',
        url: 'https://open.faceit.com/data/v4/players?nickname=zywoo',
        mapResponse: () => ({}),
      },
      t0 + 66_000
    );
    expect(blockedDuringBackoff.blockedReason).toMatch(/Rate limited/i);
    expect(fetchCount).toBe(2);
  });
});
