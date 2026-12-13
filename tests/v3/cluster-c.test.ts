import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CLUSTER_C_GAME_IDS,
  createClusterCDetectors,
  ModBridgeWatcher,
  parseWindowTitle,
} from '../../src/detectors/cluster-c';
import type { GameActivityPack } from '../../src/shared/pack-schema';

function makePack(gameId: string, defaultYieldToNative = false): GameActivityPack {
  return {
    packVersion: '3.0.0',
    gameId,
    title: gameId,
    discordAppId: '123456789012345678',
    executables: [`${gameId}.exe`],
    genre: 'sandbox',
    nativeRpcPolicy: {
      hasNativeRpc: defaultYieldToNative,
      defaultYieldToNative,
      missingFields: [],
    },
    antiCheat: { name: 'None', kernelLevel: false, warnings: [] },
    primaryCluster: 'C_WINDOW_MOD',
    activities: [],
    sessionFlows: [],
  };
}

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v3-cluster-c-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Phase V3-07: Cluster C Window Titles, Mod Bridges & Cfx Logs', () => {
  it('registers all 10 Cluster C game IDs and parses window titles safely', () => {
    expect(CLUSTER_C_GAME_IDS).toHaveLength(10);

    const mc = parseWindowTitle('minecraft', 'Minecraft 1.21.4 - Multiplayer (3rd-party Server) Nether');
    expect(mc).not.toBeNull();
    expect(mc?.activityId).toBe('survival-smp');
    expect(mc?.slots.edition).toBe('Java Edition');
    expect(mc?.slots.dimension).toBe('The Nether');
    expect(mc?.confidence).toBe(0.75);

    const gd = parseWindowTitle('geometry-dash', 'Geometry Dash - Bloodbath (78%)');
    expect(gd?.activityId).toBe('demon-grind');
    expect(gd?.slots.level).toBe('Bloodbath');
    expect(gd?.slots.pct).toBe('78%');

    const sims = parseWindowTitle('the-sims-4', 'The Sims 4 - Build Mode');
    expect(sims?.activityId).toBe('build-buy');

    const rl = parseWindowTitle('rocket-league', 'Rocket League - Ranked 2v2');
    expect(rl?.activityId).toBe('ranked-soccar');
    expect(rl?.slots.queue).toBe('Ranked 2v2');

    const wow = parseWindowTitle('world-of-warcraft', 'World of Warcraft Classic - Icecrown Citadel');
    expect(wow?.slots.edition).toBe('Classic');
    expect(wow?.slots.activity).toBe('Icecrown Citadel');
  });

  it('reads valid mod bridge JSON, rejects >64KB payloads, and recovers from atomic-write retries', async () => {
    const dir = makeTempDir();
    const warnings: string[] = [];
    const watcher = new ModBridgeWatcher({
      bridgesDir: dir,
      retryDelayMs: 5,
      onWarning: (msg) => warnings.push(msg),
    });

    // Valid bridge
    fs.writeFileSync(
      path.join(dir, 'minecraft.json'),
      JSON.stringify({
        gameId: 'minecraft',
        activityId: 'survival-smp',
        slots: { edition: 'Java Edition', dimension: 'The\n\u0007End' },
        updatedAt: Date.now(),
      })
    );
    const valid = await watcher.readBridge('minecraft');
    expect(valid).not.toBeNull();
    expect(valid?.confidence).toBe(0.95);
    expect(valid?.slots.dimension).toBe('The End');

    // Oversized > 64 KB
    const big = 'A'.repeat(66_000);
    fs.writeFileSync(path.join(dir, 'cyberpunk-2077.json'), JSON.stringify({ activityId: 'night-city', slots: { district: big } }));
    const oversized = await watcher.readBridge('cyberpunk-2077');
    expect(oversized).toBeNull();
    expect(warnings.some((w) => w.includes('oversized'))).toBe(true);

    // Malformed schema
    fs.writeFileSync(path.join(dir, 'stardew-valley.json'), JSON.stringify({ slots: { bad: 123 } }));
    expect(await watcher.readBridge('stardew-valley')).toBeNull();

    // Atomic-write empty-to-valid retry simulation
    const retryPath = path.join(dir, 'hytale.json');
    fs.writeFileSync(retryPath, '');
    setTimeout(() => {
      fs.writeFileSync(retryPath, JSON.stringify({ activityId: 'adventure-mode', slots: { zone: 'Emerald Grove' } }));
    }, 8);
    const retried = await watcher.readBridge('hytale');
    expect(retried?.activityId).toBe('adventure-mode');
    expect(retried?.slots.zone).toBe('Emerald Grove');
  });

  it('tails FiveM and RedM CitizenFX logs, masks raw IPs, and triggers native-yield handoff', async () => {
    const dir = makeTempDir();
    const fivemLog = path.join(dir, 'CitizenFX_fivem.log');
    const redmLog = path.join(dir, 'CitizenFX_redm.log');

    fs.writeFileSync(
      fivemLog,
      [
        '[1234] Connecting to 192.168.50.12:30120',
        '[1240] SetDiscordAppId(987654321)',
      ].join('\n') + '\n'
    );
    fs.writeFileSync(redmLog, '[99] Connecting to [2001:db8::1]:30120\n');

    const onNativeChange = vi.fn();
    const clusterC = createClusterCDetectors({
      modBridge: { bridgesDir: dir },
      cfxLog: {
        logPathsByGame: {
          'gta-v-fivem': [fivemLog],
          'rdr2-redm': [redmLog],
        },
        onNativeRpcStateChange: onNativeChange,
      },
    });

    const fivemPack = makePack('gta-v-fivem', true);
    const fivemState = await clusterC.pollGame(fivemPack);
    expect(fivemState).not.toBeNull();
    expect(fivemState?.priority).toBe('NATIVE_YIELD');
    expect(clusterC.cfxLog.isNativeRpcActive('gta-v-fivem')).toBe(true);
    expect(onNativeChange).toHaveBeenCalledWith('gta-v-fivem', true);
    expect(JSON.stringify(fivemState)).not.toContain('192.168.50.12');

    const redmPack = makePack('rdr2-redm', true);
    const redmState = await clusterC.pollGame(redmPack);
    expect(redmState?.priority).toBe('DETECTOR_TIER_C');
    expect(redmState?.slots.region).toBe('[Protected Server]');
  });
});
