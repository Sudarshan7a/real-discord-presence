import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PriorityArbitrator } from '../../src/core/priority-arbitrator';
import {
  computeNormalizedRoiRect,
  VisionSupervisor,
} from '../../src/detectors/cluster-d/vision-supervisor';
import { type GameActivityPack, VisualRoiRuleSchema } from '../../src/shared/pack-schema';

function makeFakePack(): GameActivityPack {
  return {
    packVersion: '3.0.0',
    gameId: 'genshin-impact',
    title: 'Genshin Impact',
    aliases: { cn: ['原神'], short: ['GI'] },
    discordAppId: '762434991303950386',
    executables: ['GenshinImpact.exe'],
    genre: 'action-rpg',
    nativeRpcPolicy: { hasNativeRpc: false, defaultYieldToNative: false, missingFields: [] },
    antiCheat: { name: 'HoYoProtect', kernelLevel: true, warnings: [] },
    primaryCluster: 'D_PASSIVE_OCR',
    activities: [
      {
        id: 'spiral-abyss',
        category: 'endgame',
        label: 'Spiral Abyss',
        detailsTemplate: 'Spiral Abyss {{floor}}',
        stateTemplate: 'Solo Challenge',
        statusDisplayType: 2,
        socialPillars: ['Flex'],
        slots: {
          floor: {
            id: 'floor',
            label: 'Floor',
            options: ['Floor 12-1', 'Floor 12-3'],
            defaultValue: 'Floor 12-3',
          },
        },
        timestampPolicy: 'activity',
        assets: { largeImage: 'genshin_cover' },
      },
    ],
    sessionFlows: [],
  };
}

class MockChildProcess extends EventEmitter {
  public stdin = new PassThrough();
  public stdout = new PassThrough();
  public stderr = new PassThrough();
  public killed = false;
  public writtenLines: Array<Record<string, unknown>> = [];

  constructor() {
    super();
    this.stdin.on('data', (chunk: Buffer) => {
      for (const line of chunk.toString().split('\n')) {
        if (line.trim()) this.writtenLines.push(JSON.parse(line));
      }
    });
  }

  public kill(): boolean {
    this.killed = true;
    return true;
  }
}

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v3-vision-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.useRealTimers();
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d && fs.existsSync(d)) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('Phase V3-12: VisionSupervisor, Starter ROI Packs & Calibration Math', () => {
  it('validates all 12 starter ROI packs in core-cluster-d-rois.json against VisualRoiRuleSchema', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'packs/roi/core-cluster-d-rois.json'), 'utf8')
    ) as { games: Record<string, unknown[]> };

    const expectedIds = [
      'genshin-impact',
      'wuthering-waves',
      'where-winds-meet',
      'zenless-zone-zero',
      'fortnite',
      'marathon',
      'stalzone',
      'valorant',
      'overwatch',
      'helldivers-2',
      'deadlock',
      'honkai-star-rail',
    ];
    for (const id of expectedIds) {
      const rules = raw.games[id];
      expect(Array.isArray(rules)).toBe(true);
      expect(rules!.length).toBeGreaterThanOrEqual(1);
      for (const rule of rules!) {
        expect(() => VisualRoiRuleSchema.parse(rule)).not.toThrow();
      }
    }
  });

  it('degrades gracefully when sidecar binary is absent and computes normalized ROI boxes', () => {
    const sup = new VisionSupervisor({ sidecarPath: path.join(os.tmpdir(), 'nonexistent-sidecar.exe') });
    expect(sup.isSidecarInstalled()).toBe(false);
    expect(sup.getStatus().installed).toBe(false);

    const roi = computeNormalizedRoiRect({ x: 384, y: 108 }, { x: 768, y: 216 }, 1920, 1080);
    expect(roi).toEqual({ x: 0.2, y: 0.1, w: 0.2, h: 0.1 });
  });

  it('forwards focus pause/resume, auto-restarts on crash backoff, and requires 2 ticks in PriorityArbitrator', async () => {
    vi.useFakeTimers();
    const dir = makeTempDir();
    const fakeExe = path.join(dir, 'presence-vision-sidecar.exe');
    fs.writeFileSync(fakeExe, 'stub');

    const children: MockChildProcess[] = [];
    const arbitrator = new PriorityArbitrator();
    const pack = makeFakePack();
    arbitrator.attachGame(pack);

    const sup = new VisionSupervisor({
      sidecarPath: fakeExe,
      userPacksDir: dir,
      baseBackoffMs: 100,
      arbitrator,
      spawnFn: (() => {
        const proc = new MockChildProcess();
        children.push(proc);
        return proc as unknown as ReturnType<typeof import('node:child_process').spawn>;
      }) as unknown as typeof import('node:child_process').spawn,
    });

    sup.attachClusterDGame(pack, [], true);
    expect(children).toHaveLength(1);
    const proc1 = children[0]!;
    expect(proc1.writtenLines.some((c) => c.cmd === 'start')).toBe(true);

    // 2-tick Cluster D confirmation
    const detectionLine = `${JSON.stringify({
      event: 'detection',
      gameId: 'genshin-impact',
      activityId: 'spiral-abyss',
      slots: { floor: 'Floor 12-3' },
      confidence: 0.92,
      roiId: 'genshin-abyss-floor',
    })}\n`;
    proc1.stdout.write(detectionLine);
    expect(arbitrator.getSnapshot().activePriority).toBe('SESSION_FLOW_FALLBACK');
    proc1.stdout.write(detectionLine);
    expect(arbitrator.getSnapshot().activePriority).toBe('DETECTOR_TIER_D');

    // Focus pause / resume
    sup.setForegroundFocus(false);
    expect(proc1.writtenLines.some((c) => c.cmd === 'pause')).toBe(true);
    sup.setForegroundFocus(true);
    expect(proc1.writtenLines.some((c) => c.cmd === 'resume')).toBe(true);

    // Crash auto-restart backoff
    proc1.emit('exit', 1);
    expect(sup.getStatus().restartAttempts).toBe(1);
    await vi.advanceTimersByTimeAsync(110);
    expect(children).toHaveLength(2);

    // Exports patched ROI rule override to userPacksDir
    const saved = sup.saveRoiRuleOverride(pack, {
      id: 'custom-roi',
      targetActivityId: 'spiral-abyss',
      layoutAnchor: 'virtual-16x9',
      rectNormalized: { x: 0.25, y: 0.05, w: 0.3, h: 0.1 },
      ocrLocalePatterns: { en: ['Spiral Abyss'] },
    });
    expect(fs.existsSync(saved.savedPath)).toBe(true);
    sup.dispose();
  });
});
