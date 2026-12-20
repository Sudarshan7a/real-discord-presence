import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import type { DossierRegistry } from '../../src/core/dossier-registry';
import type { StructuredLogger } from '../../src/core/logger';
import type { PackRegistry } from '../../src/core/pack-registry';
import type { VisionSupervisor } from '../../src/detectors/cluster-d/vision-supervisor';
import { VisualRoiRuleSchema } from '../../src/shared/pack-schema';
import type { FusionOrchestrator } from '../../src/v4/fusion-orchestrator';
import type { TelemetryBus } from '../../src/v4/telemetry-bus';
import type { VisionSupervisorV2 } from '../../src/v4/vision-supervisor-v2';
import { handleIpc } from './ipc-handlers';
import { sendToRenderer } from './window';

const PrestigePolicyInputSchema = z.enum(['strict', 'balanced', 'off']);

const TestPngInputSchema = z.object({
  packId: z.string().regex(/^[a-z0-9-]+$/),
  pngBase64: z.string().min(16).max(16 * 1024 * 1024),
});

const SaveOffsetsInputSchema = z.object({
  packId: z.string().regex(/^[a-z0-9-]+$/),
  rule: VisualRoiRuleSchema,
});

export function redactDiagnosticText(raw: string): string {
  return raw
    .replace(/[A-Za-z]:\\\\?Users\\\\?[^\\/"'\s]+/gi, 'C:\\Users\\<REDACTED>')
    .replace(/\/Users\/[^/"'\s]+/gi, '/Users/<REDACTED>')
    .replace(/(password|token|apikey|api_key)\s*[:=]\s*["']?[^"'\s,}]+/gi, '$1=<REDACTED>')
    .replace(/Basic\s+[A-Za-z0-9+/=]+/gi, 'Basic <REDACTED>');
}

export interface V4IpcDependencies {
  telemetryBus: TelemetryBus;
  fusionOrchestrator: FusionOrchestrator;
  dossierRegistry: DossierRegistry;
  visionSupervisor: VisionSupervisor;
  visionSupervisorV2: VisionSupervisorV2;
  packRegistry: PackRegistry;
  logger: StructuredLogger;
}

export interface V4IpcHandle {
  dispose: () => void;
  unsubscribeInspector: () => void;
}

export function registerV4IpcHandlers(deps: V4IpcDependencies): V4IpcHandle {
  const {
    telemetryBus,
    fusionOrchestrator,
    dossierRegistry,
    visionSupervisor,
    visionSupervisorV2,
    packRegistry,
    logger,
  } = deps;

  let unsubscribeBus: (() => void) | null = null;

  const unsubscribeInspector = () => {
    unsubscribeBus?.();
    unsubscribeBus = null;
  };

  const getSnapshot = () => ({
    history: telemetryBus.getHistory(250),
    prestigePolicy: fusionOrchestrator.getPrestigePolicy(),
    activeDossiers: dossierRegistry.size(),
  });

  handleIpc('dossiers:list', () => dossierRegistry.listAll());

  handleIpc('v4:inspector:subscribe', () => {
    if (!unsubscribeBus) {
      unsubscribeBus = telemetryBus.subscribeInspector((entry) => {
        sendToRenderer('v4:inspector:event', entry);
      });
    }
    return getSnapshot();
  });

  handleIpc('v4:inspector:unsubscribe', () => {
    const had = unsubscribeBus !== null;
    unsubscribeInspector();
    return { unsubscribed: had };
  });

  handleIpc('v4:inspector:snapshot', () => getSnapshot());

  handleIpc('v4:prestige:setPolicy', (_e, rawPolicy) => {
    const policy = PrestigePolicyInputSchema.parse(rawPolicy);
    fusionOrchestrator.setPrestigePolicy(policy);
    logger.info('v4-prestige', `Prestige Gate policy updated to ${policy}`);
    return { prestigePolicy: policy };
  });

  handleIpc('v4:calibration:captureFrame', async (_e, hwndTitleHint) => {
    const tmpFile = path.join(os.tmpdir(), `gpe-v4-cal-${Date.now()}.png`);
    const res = await visionSupervisor.grabFrame(hwndTitleHint, tmpFile);
    if (!res.ok) return { ok: false, error: res.error };
    try {
      const b64 = (await fsp.readFile(tmpFile)).toString('base64');
      await fsp.rm(tmpFile, { force: true });
      return { ok: true, dataUrl: `data:image/png;base64,${b64}`, width: res.width, height: res.height };
    } catch {
      return { ok: false, error: 'Failed to read captured calibration frame' };
    }
  });

  handleIpc('v4:calibration:testPng', async (_e, rawInput) => {
    const input = TestPngInputSchema.parse(rawInput);
    const cleanB64 = input.pngBase64.replace(/^data:image\/png;base64,/, '');
    const buf = Buffer.from(cleanB64, 'base64');
    if (buf.length < 8) {
      return { ok: false, tick: null, error: 'Invalid PNG buffer' };
    }

    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const tmpPng = path.join(os.tmpdir(), `gpe-v4-test-${stamp}.png`);
    const tmpProf = path.join(os.tmpdir(), `gpe-v4-prof-${stamp}.json`);
    let hasProfile = false;
    try {
      await fsp.writeFile(tmpPng, buf);
      const dossier = dossierRegistry.getByPackId(input.packId);
      if (dossier?.c4) {
        hasProfile = true;
        await fsp.writeFile(
          tmpProf,
          JSON.stringify({
            v: 2,
            cmd: 'configure_profile',
            packId: dossier.packId,
            anchors: Array.isArray(dossier.c4['anchors']) ? dossier.c4['anchors'] : [],
            ocrRegions: Array.isArray(dossier.c4['ocrRegions']) ? dossier.c4['ocrRegions'] : [],
            emblemProbes: Array.isArray(dossier.c4['emblemProbes']) ? dossier.c4['emblemProbes'] : [],
          }),
          'utf8'
        );
      }
      const tick = await visionSupervisorV2.replayFrameOffline(
        tmpPng,
        hasProfile ? tmpProf : undefined
      );
      return {
        ok: tick !== null,
        tick,
        error: tick ? undefined : 'Vision sidecar replay returned no tick (verify sidecar binary is built)',
      };
    } finally {
      await fsp.rm(tmpPng, { force: true }).catch(() => {});
      await fsp.rm(tmpProf, { force: true }).catch(() => {});
    }
  });

  handleIpc('v4:calibration:saveOffsets', (_e, rawInput) => {
    const input = SaveOffsetsInputSchema.parse(rawInput);
    const resolved = packRegistry.resolveByGameId(input.packId);
    if (!resolved) {
      throw new Error(`Unknown pack for calibration offset save: ${input.packId}`);
    }
    const out = visionSupervisor.saveRoiRuleOverride(resolved.pack, input.rule);
    packRegistry.reloadFromDisk();
    logger.info('v4-calibration', 'Saved V4 calibration ROI override', {
      packId: input.packId,
      roiId: input.rule.id,
    });
    return out;
  });

  return {
    dispose: unsubscribeInspector,
    unsubscribeInspector,
  };
}
