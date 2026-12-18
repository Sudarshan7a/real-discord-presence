import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { compileDossiersFromDir } from '../../scripts/compile-dossiers';
import { FusionOrchestrator } from '../../src/v4/fusion-orchestrator';
import { PrestigeCopyCompiler } from '../../src/v4/prestige-copy-compiler';
import { TelemetryBus } from '../../src/v4/telemetry-bus';

describe('Phase V4-08: 23 MMO, Sandbox, Fighting, Sim-Racing & Indie Replays (63 Total)', () => {
  it('compiles 23 mmo/sim/indie dossiers and 63 total dossiers across dossiers/', () => {
    const batch = compileDossiersFromDir(path.join(process.cwd(), 'dossiers', 'mmo-sim-indie'));
    expect(batch.totalDossiers).toBe(23);

    const all = compileDossiersFromDir(path.join(process.cwd(), 'dossiers'));
    expect(all.totalDossiers).toBe(63);

    const compiler = new PrestigeCopyCompiler();
    for (const dossier of batch.dossiers) {
      expect(dossier.replays?.length).toBeGreaterThanOrEqual(2);
      for (const replay of dossier.replays ?? []) {
        const bus = new TelemetryBus(50);
        const orch = new FusionOrchestrator(bus, { dwellMs: 0, publishThrottleMs: 0 });
        const base = 1_000_000;
        let maxTs = base;
        for (const sig of replay.signals) {
          const ts = base + sig.tsOffsetMs;
          maxTs = Math.max(maxTs, ts);
          bus.publish({ packId: dossier.packId, channel: sig.channel, tsMs: ts, ttlMs: 30_000, fields: sig.fields });
        }
        const out = orch.evaluate(dossier, maxTs + 10);
        expect(out.verdict.promoted).toBe(replay.expectedPrestige);
        const payload = compiler.compile({ dossier, fused: out.fused, verdict: out.verdict, nowMs: maxTs });
        if (replay.expectedDetailsContains) expect(payload.details).toContain(replay.expectedDetailsContains);
        if (replay.expectedStateContains) expect(payload.state).toContain(replay.expectedStateContains);
      }
    }
  });
});
