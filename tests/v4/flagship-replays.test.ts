import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { compileDossiersFromDir } from '../../scripts/compile-dossiers';
import { FusionOrchestrator } from '../../src/v4/fusion-orchestrator';
import { PrestigeCopyCompiler } from '../../src/v4/prestige-copy-compiler';
import { TelemetryBus } from '../../src/v4/telemetry-bus';

describe('Phase V4-05: 5 Flagship Deep Intelligence Replays', () => {
  it('compiles all 5 flagship dossiers and passes prestige + suppressed replays', () => {
    const catalog = compileDossiersFromDir(path.join(process.cwd(), 'dossiers', 'flagship'));
    expect(catalog.totalDossiers).toBe(5);

    const compiler = new PrestigeCopyCompiler();
    for (const dossier of catalog.dossiers) {
      expect(dossier.replays?.length).toBeGreaterThanOrEqual(2);
      for (const replay of dossier.replays ?? []) {
        const bus = new TelemetryBus(50);
        const orch = new FusionOrchestrator(bus, { dwellMs: 0, publishThrottleMs: 0 });
        const base = 1_000_000;
        let maxTs = base;

        for (const sig of replay.signals) {
          const ts = base + sig.tsOffsetMs;
          maxTs = Math.max(maxTs, ts);
          bus.publish({
            packId: dossier.packId,
            channel: sig.channel,
            tsMs: ts,
            ttlMs: 30_000,
            fields: sig.fields,
          });
        }

        const out = orch.evaluate(dossier, maxTs + 10);
        expect(out.verdict.promoted).toBe(replay.expectedPrestige);
        const payload = compiler.compile({ dossier, fused: out.fused, verdict: out.verdict, nowMs: maxTs });

        if (replay.expectedDetailsContains) {
          expect(payload.details).toContain(replay.expectedDetailsContains);
        }
        if (replay.expectedStateContains) {
          expect(payload.state).toContain(replay.expectedStateContains);
        }
        if (dossier.soloLocked) {
          expect(payload.party).toBeUndefined();
        }
      }
    }
  });
});
