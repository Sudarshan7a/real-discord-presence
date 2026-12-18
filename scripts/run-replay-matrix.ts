import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CompiledCatalogSchema } from '../src/shared/dossier-schema';
import { FusionOrchestrator } from '../src/v4/fusion-orchestrator';
import { PrestigeCopyCompiler } from '../src/v4/prestige-copy-compiler';
import { TelemetryBus } from '../src/v4/telemetry-bus';

export interface ReplayMatrixReport {
  timestamp: string;
  totalDossiers: number;
  totalReplays: number;
  passedGames: number;
  failedGames: number;
  failures: Array<{ packId: string; replayId: string; reason: string }>;
  overallStatus: 'PASS' | 'FAIL';
}

export function runReplayMatrix(rootDir = process.cwd()): ReplayMatrixReport {
  const compiledPath = path.join(rootDir, 'src', 'generated', 'v4-dossiers.json');
  const catalog = CompiledCatalogSchema.parse(JSON.parse(fs.readFileSync(compiledPath, 'utf8')));
  const compiler = new PrestigeCopyCompiler();

  let totalReplays = 0;
  let passedGames = 0;
  let failedGames = 0;
  const failures: Array<{ packId: string; replayId: string; reason: string }> = [];

  for (const dossier of catalog.dossiers) {
    const replays = dossier.replays ?? [];
    let gameOk = replays.length >= 2;
    if (!gameOk) {
      failures.push({ packId: dossier.packId, replayId: '<none>', reason: 'Fewer than 2 replay fixtures' });
    }

    for (const replay of replays) {
      totalReplays += 1;
      const bus = new TelemetryBus(50);
      const orch = new FusionOrchestrator(bus, { dwellMs: 0, publishThrottleMs: 0 });
      const baseTs = 1_000_000;
      let maxTs = baseTs;

      for (const sig of replay.signals) {
        const ts = baseTs + sig.tsOffsetMs;
        maxTs = Math.max(maxTs, ts);
        bus.publish({ packId: dossier.packId, channel: sig.channel, tsMs: ts, ttlMs: 30_000, fields: sig.fields });
      }

      const out = orch.evaluate(dossier, maxTs + 10);
      const payload = compiler.compile({ dossier, fused: out.fused, verdict: out.verdict, nowMs: maxTs });

      const reasons: string[] = [];
      if (out.verdict.promoted !== replay.expectedPrestige) {
        reasons.push(`expected prestige=${replay.expectedPrestige}, got ${out.verdict.promoted}`);
      }
      if (!payload.details || payload.details.length < 2 || payload.details.length > 128) {
        reasons.push(`invalid details length: ${payload.details?.length ?? 0}`);
      }
      if (!payload.state || payload.state.length < 2 || payload.state.length > 128) {
        reasons.push(`invalid state length: ${payload.state?.length ?? 0}`);
      }
      if (dossier.soloLocked && payload.party !== undefined) {
        reasons.push('soloLocked dossier emitted party');
      }
      if (replay.expectedDetailsContains && !payload.details?.includes(replay.expectedDetailsContains)) {
        reasons.push(`details "${payload.details}" missing "${replay.expectedDetailsContains}"`);
      }
      if (replay.expectedStateContains && !payload.state?.includes(replay.expectedStateContains)) {
        reasons.push(`state "${payload.state}" missing "${replay.expectedStateContains}"`);
      }

      if (reasons.length > 0) {
        gameOk = false;
        failures.push({ packId: dossier.packId, replayId: replay.id, reason: reasons.join('; ') });
      }
    }

    if (gameOk) passedGames += 1;
    else failedGames += 1;
  }

  const report: ReplayMatrixReport = {
    timestamp: new Date().toISOString(),
    totalDossiers: catalog.totalDossiers,
    totalReplays,
    passedGames,
    failedGames,
    failures,
    overallStatus: failedGames === 0 && catalog.totalDossiers === 63 && totalReplays >= 126 ? 'PASS' : 'FAIL',
  };

  const logsDir = path.join(rootDir, 'logs');
  fs.mkdirSync(logsDir, { recursive: true });
  fs.writeFileSync(path.join(logsDir, 'v4-replay-matrix-report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
  return report;
}

const isEntry =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntry) {
  const report = runReplayMatrix(process.cwd());
  console.log(
    `Replay matrix ${report.overallStatus}: ${report.passedGames}/${report.totalDossiers} games, ${report.totalReplays} replays, ${report.failures.length} failures.`
  );
  if (report.overallStatus !== 'PASS') process.exit(1);
}
