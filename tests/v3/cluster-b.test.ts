import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PackRegistry } from '../../src/core/pack-registry';
import {
  CLUSTER_B_LOG_PROFILES,
  ClusterBLogTailDetector,
  matchLogLines,
} from '../../src/detectors/cluster-b/log-rule-profiles';
import { LogBurstCoalescer, LogTailEngine } from '../../src/detectors/cluster-b/log-tail-engine';
import { parseRobloxLogLine } from '../../src/detectors/cluster-b/roblox-corestrap-parser';

const ROOT = path.resolve(__dirname, '../..');
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpe-clb-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.useRealTimers();
  for (const d of tempDirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('Phase V3-06: Cluster B Non-Locking Log Tailer (12 Games)', () => {
  it('tails append-only streams, seeks last 64KB on huge files, and resets on truncation/rotation', async () => {
    const dir = makeTempDir();
    const logPath = path.join(dir, 'Client.txt');

    // Create > 64KB initial history so initial attach seeks tail window
    const oldPadding = `${'0'.repeat(70_000)}\n`;
    fs.writeFileSync(logPath, `${oldPadding}2026/12/13 You have entered Ziggurat Refuge.\n`, 'utf8');

    const engine = new LogTailEngine();
    const first = await engine.readNewLines(logPath);
    expect(first.some((l) => l.includes('Ziggurat Refuge'))).toBe(true);
    expect(engine.getCursor(logPath)?.byteOffset).toBeGreaterThan(65_536);

    // Append a new line
    fs.appendFileSync(logPath, '2026/12/13 is now level 96\n', 'utf8');
    const second = await engine.readNewLines(logPath);
    expect(second).toEqual(['2026/12/13 is now level 96']);

    // Truncate / rotate log smaller than cursor
    fs.writeFileSync(logPath, '2026/12/13 You have entered Tier 16 Waystone.\n', 'utf8');
    const rotated = await engine.readNewLines(logPath);
    expect(rotated).toEqual(['2026/12/13 You have entered Tier 16 Waystone.']);
    expect(engine.getCursor(logPath)?.truncatedCount).toBe(1);
  });

  it('merges 2-second bursts cleanly in LogBurstCoalescer', async () => {
    vi.useFakeTimers();
    const committed: string[] = [];
    const coalescer = new LogBurstCoalescer<string>({
      burstMs: 2000,
      onCommit: (v) => committed.push(v),
    });

    coalescer.push('line-1');
    await vi.advanceTimersByTimeAsync(500);
    coalescer.push('line-2');
    await vi.advanceTimersByTimeAsync(500);
    coalescer.push('line-3');
    expect(committed).toEqual([]);

    await vi.advanceTimersByTimeAsync(2000);
    expect(committed).toEqual(['line-3']);
    coalescer.dispose();
  });

  it('parses Roblox [BloxstrapRPC] JSON and Place IDs safely', () => {
    const rpc = parseRobloxLogLine(
      '2026-12-13 [FLog::Output] [BloxstrapRPC] {"command":"SetRichPresence","data":{"details":"Dress To Impress","state":"Runway Round","timeStart":1780000000}}'
    );
    expect(rpc?.slots.experience).toBe('Dress To Impress');
    expect(rpc?.slots.substatus).toBe('Runway Round');
    expect(rpc?.inGameTimestampStart).toBe(1780000000);

    const place = parseRobloxLogLine("Joining game 'abc' place 155615604 at 1.2.3.4 universeId=73885930");
    expect(place?.slots.experience).toContain('155615604');
  });

  it('covers all 12 Cluster B game profiles and integrates with ClusterBLogTailDetector', async () => {
    expect(CLUSTER_B_LOG_PROFILES).toHaveLength(12);

    const dir = makeTempDir();
    const poeLog = path.join(dir, 'Client.txt');
    fs.writeFileSync(poeLog, '2026/12/13 You have entered Trial of Sekhemas.\n', 'utf8');

    const registry = new PackRegistry({
      expansionPacksDir: path.join(ROOT, 'packs/expansion'),
    });
    registry.loadCategoryBundle('rpg-mmo-gacha');

    const detector = new ClusterBLogTailDetector({ 'path-of-exile-2': [poeLog] });
    const detected = await detector.poll(registry.resolveByGameId('path-of-exile-2')!.pack);
    expect(detected?.slots.zone).toBe('Trial of Sekhemas');
    expect(detected?.confidence).toBe(0.9);

    // Quick rule check across remaining profiles
    const peakProfile = CLUSTER_B_LOG_PROFILES.find((p) => p.gameId === 'peak')!;
    const peakState = matchLogLines('peak', ['Entering Biome: The Citadel'], peakProfile.rules);
    expect(peakState?.slots.biome).toBe('The Citadel');
  });
});
