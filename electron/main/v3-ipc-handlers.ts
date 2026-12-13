import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BrowserWindow } from 'electron';
import { composeActivity } from '../../src/core/activity-composer';
import type { StructuredLogger } from '../../src/core/logger';
import type { PackRegistry } from '../../src/core/pack-registry';
import type { PriorityArbitrator } from '../../src/core/priority-arbitrator';
import { buildSavedGameFromPack } from '../../src/core/v3-runtime-coordinator';
import type { VisionSupervisor } from '../../src/detectors/cluster-d/vision-supervisor';
import type { DiscordGameCatalog } from '../../src/games/discord-catalog';
import type { LibraryStore } from '../../src/games/library-store';
import { handleIpc } from './ipc-handlers';
import { setMiniMode, setWindowAlwaysOnTop } from './window';
import {
  checkAdminElevationParity,
  checkForzaUwpLoopback,
  installValveGsiConfig,
} from './wizards-service';

export interface V3IpcDependencies {
  store: LibraryStore;
  catalog: DiscordGameCatalog;
  packRegistry: PackRegistry;
  arbitrator: PriorityArbitrator;
  visionSupervisor: VisionSupervisor;
  logger: StructuredLogger;
  getMainWindow: () => BrowserWindow | null;
  notifyGamesUpdated: () => void;
}

export function registerV3IpcHandlers(deps: V3IpcDependencies): void {
  const { store, catalog, packRegistry, arbitrator, visionSupervisor, logger, getMainWindow, notifyGamesUpdated } = deps;

  handleIpc('packs:list', () => packRegistry.listAllPacks().map((r) => r.pack));
  handleIpc('packs:archetypes', () => packRegistry.listArchetypes());

  handleIpc('packs:compose', (_e, opts) => {
    const resolved = packRegistry.resolveByGameId(opts.gameId);
    if (!resolved) return null;
    const composed = composeActivity({
      pack: resolved.pack,
      activityId: opts.activityId,
      slotOverrides: opts.slotOverrides,
      partyCurrent: opts.partyCurrent,
      startTimestamp: opts.startTimestamp,
      endTimestamp: opts.endTimestamp,
      countdownSeconds: opts.countdownSeconds,
    });
    return {
      payload: composed.payload,
      resolvedSlots: composed.resolvedSlots,
      soloLocked: composed.soloLocked,
    };
  });

  handleIpc('packs:selectIntoLibrary', (_e, gameId) => {
    const resolved = packRegistry.resolveByGameId(gameId);
    if (!resolved) throw new Error(`Unknown V3 pack: ${gameId}`);
    const pack = resolved.pack;
    arbitrator.attachGame(pack);
    logger.info('packs', 'Selected V3 pack in UI', { gameId: pack.gameId, cluster: pack.primaryCluster });

    const existing = store
      .getGames(true)
      .find((g) => g.id === pack.gameId || (pack.discordAppId && g.clientId === pack.discordAppId));
    if (existing) {
      if (!existing.enabled) {
        const enabled = store.updateGame(existing.id, { enabled: true });
        notifyGamesUpdated();
        return enabled;
      }
      return existing;
    }

    const iconMatch = catalog.search(pack.title, 3).find((c) => c.id === pack.discordAppId) ?? null;
    const saved = store.upsertGame(buildSavedGameFromPack(pack, iconMatch?.iconUrl ?? null));
    notifyGamesUpdated();
    return saved;
  });

  handleIpc('arbitrator:getState', () => arbitrator.getSnapshot());
  handleIpc('arbitrator:setManualLock', (_e, locked) => {
    logger.info('arbitrator', `Manual Lock ${locked ? 'enabled' : 'disabled'}`);
    return arbitrator.setManualLock(locked);
  });
  handleIpc('arbitrator:setManualActivity', (_e, activityId, slots, lock) => {
    logger.info('arbitrator', 'Manual stage activity selected', { activityId, slots, lock: lock ?? false });
    return arbitrator.setManualActivity(activityId, slots, lock ?? false);
  });
  handleIpc('arbitrator:setYieldToNative', (_e, yieldNative) => {
    logger.info('arbitrator', `Yield to Native RPC ${yieldNative ? 'enabled' : 'disabled'}`);
    return arbitrator.setYieldToNative(yieldNative);
  });
  handleIpc('arbitrator:applySuggestion', () => {
    logger.info('arbitrator', 'User applied pending detection suggestion');
    return arbitrator.applyPendingSuggestion();
  });

  handleIpc('window:setMiniMode', (_e, enabled) => {
    logger.info('window', `Companion Mini-Mode ${enabled ? 'entered' : 'exited'}`);
    return setMiniMode(enabled);
  });
  handleIpc('window:setAlwaysOnTop', (_e, alwaysOnTop) => {
    logger.info('window', `Mini-Mode Always-on-Top ${alwaysOnTop ? 'pinned' : 'unpinned'}`);
    return setWindowAlwaysOnTop(alwaysOnTop);
  });

  handleIpc('vision:getStatus', () => visionSupervisor.getStatus());
  handleIpc('vision:grabFrame', async (_e, hwndTitleHint) => {
    const tmpFile = path.join(os.tmpdir(), `presence-roi-${Date.now()}.png`);
    const res = await visionSupervisor.grabFrame(hwndTitleHint, tmpFile);
    if (!res.ok) return { ok: false, error: res.error };
    try {
      const b64 = fs.readFileSync(tmpFile).toString('base64');
      fs.unlinkSync(tmpFile);
      return { ok: true, dataUrl: `data:image/png;base64,${b64}`, width: res.width, height: res.height };
    } catch {
      return { ok: false, error: 'Failed to read captured calibration frame' };
    }
  });
  handleIpc('vision:saveRoiRule', (_e, gameId, rule) => {
    const resolved = packRegistry.resolveByGameId(gameId);
    if (!resolved) throw new Error(`Unknown pack for ROI rule: ${gameId}`);
    const out = visionSupervisor.saveRoiRuleOverride(resolved.pack, rule);
    packRegistry.reloadFromDisk();
    logger.info('vision', 'Saved custom ROI rule override', { gameId, roiId: rule.id, path: out.savedPath });
    return out;
  });

  handleIpc('wizards:installValveGsi', async (_e, game) => {
    const res = await installValveGsiConfig(getMainWindow(), game);
    logger.info('wizard', `Valve GSI install (${game})`, res);
    return res;
  });
  handleIpc('wizards:checkForzaLoopback', async () => {
    const res = await checkForzaUwpLoopback();
    logger.info('wizard', 'Checked Forza UWP loopback exemption', { exempt: res.exempt });
    return res;
  });
  handleIpc('wizards:checkElevationParity', async () => {
    const res = await checkAdminElevationParity();
    arbitrator.setElevationMismatch(res.mismatch);
    logger.info('wizard', 'Checked admin elevation parity', res);
    return res;
  });
}

export function resolvePacksRoot(appPath: string, isPackaged: boolean, resourcesPath: string): string {
  const candidates = isPackaged
    ? [`${resourcesPath}/packs`, `${appPath}/packs`]
    : [`${appPath}/packs`, `${appPath}/../packs`, `${process.cwd()}/packs`];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidates[0] ?? `${appPath}/packs`;
}
