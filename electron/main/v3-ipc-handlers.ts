import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BrowserWindow } from 'electron';
import { composeActivity } from '../../src/shared/activity-composer';
import type { StructuredLogger } from '../../src/core/logger';
import type { PackRegistry } from '../../src/core/pack-registry';
import type { PriorityArbitrator } from '../../src/core/priority-arbitrator';
import type { StubCoordinator } from '../../src/core/stub-coordinator';
import { buildSavedGameFromPack } from '../../src/core/v3-runtime-coordinator';
import type { VisionSupervisor } from '../../src/detectors/cluster-d/vision-supervisor';
import type { DiscordGameCatalog } from '../../src/games/discord-catalog';
import type { LibraryStore } from '../../src/games/library-store';
import { repairDiscordAppId, resolveGameIconUrl } from '../../src/shared/bundled-icons';
import { getDiscordMetadata } from '../../src/shared/discord-game-metadata';
import { dossierToActivityPack, savedGameToActivityPack } from '../../src/shared/pack-fallback';
import type { DossierRegistry } from '../../src/core/dossier-registry';
import { handleIpc } from './ipc-handlers';
import {
  closeMainWindow,
  isMainWindowMaximized,
  minimizeMainWindow,
  sendToRenderer,
  setMiniMode,
  setWindowAlwaysOnTop,
  toggleMaximizeMainWindow,
} from './window';
import {
  checkAdminElevationParity,
  checkForzaUwpLoopback,
  installValveGsiConfig,
} from './wizards-service';

export interface V3IpcDependencies {
  store: LibraryStore;
  catalog: DiscordGameCatalog;
  packRegistry: PackRegistry;
  dossierRegistry?: DossierRegistry;
  arbitrator: PriorityArbitrator;
  visionSupervisor: VisionSupervisor;
  logger: StructuredLogger;
  getMainWindow: () => BrowserWindow | null;
  notifyGamesUpdated: () => void;
  getStubCoordinator?: () => StubCoordinator | null;
}

export function registerV3IpcHandlers(deps: V3IpcDependencies): void {
  const {
    store,
    catalog,
    packRegistry,
    dossierRegistry,
    arbitrator,
    visionSupervisor,
    logger,
    getMainWindow,
    notifyGamesUpdated,
    getStubCoordinator,
  } = deps;

  handleIpc('packs:list', () => packRegistry.listAllPacks().map((r) => r.pack));
  handleIpc('packs:archetypes', () => packRegistry.listArchetypes());
  handleIpc('packs:reload', () => {
    packRegistry.reloadFromDisk();
    const count = packRegistry.listAllPacks().length;
    logger.info('packs', 'Reloaded packs from disk', { count });
    sendToRenderer('packs:reloaded');
    notifyGamesUpdated();
    return { count };
  });

  handleIpc('packs:compose', (_e, opts) => {
    const resolvedPack = packRegistry.resolveByGameId(opts.gameId)?.pack;
    const dossier = !resolvedPack ? dossierRegistry?.getByPackId(opts.gameId) ?? null : null;
    const saved = !resolvedPack && !dossier ? store.getById(opts.gameId) : undefined;
    const cat = saved
      ? catalog.listAll().find((c) => c.id === repairDiscordAppId(saved.clientId)) ?? null
      : null;
    const pack =
      resolvedPack ??
      (dossier ? dossierToActivityPack(dossier) : saved ? savedGameToActivityPack(saved, cat) : null);
    if (!pack) return null;
    const composed = composeActivity({
      pack,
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
    const dossierRegistry = deps.dossierRegistry;
    const resolvedPack = packRegistry.resolveByGameId(gameId)?.pack;
    const dossierMatch = !resolvedPack ? dossierRegistry?.getByPackId(gameId) ?? null : null;
    let pack = resolvedPack ?? (dossierMatch ? dossierToActivityPack(dossierMatch) : null);

    if (!pack) {
      // Support selecting ANY SavedGame or Discord Catalog entry cleanly without throwing
      const existingSaved = store
        .getGames(true)
        .find((g) => g.id === gameId || repairDiscordAppId(g.clientId) === repairDiscordAppId(gameId));
      const catEntry =
        catalog.listAll().find((c) => c.id === (existingSaved ? repairDiscordAppId(existingSaved.clientId) : gameId)) ??
        null;
      if (existingSaved) {
        const nextClientId = repairDiscordAppId(existingSaved.clientId) || existingSaved.clientId;
        const nextIcon = resolveGameIconUrl(existingSaved.id, nextClientId, catEntry?.iconUrl ?? existingSaved.iconUrl);
        const saved =
          !existingSaved.enabled || nextClientId !== existingSaved.clientId || nextIcon !== existingSaved.iconUrl
            ? store.updateGame(existingSaved.id, { enabled: true, clientId: nextClientId, iconUrl: nextIcon })
            : existingSaved;
        if (saved !== existingSaved) notifyGamesUpdated();
        pack = savedGameToActivityPack(saved, catEntry);
        arbitrator.attachGame(pack);
        return saved;
      }
      if (catEntry) {
        const saved = store.addFromCatalog(catEntry);
        notifyGamesUpdated();
        pack = savedGameToActivityPack(saved, catEntry);
        arbitrator.attachGame(pack);
        return saved;
      }
      throw new Error(`Unknown V3 pack: ${gameId}`);
    }

    const canonicalAppId = repairDiscordAppId(pack.discordAppId) || pack.discordAppId;
    const normalizedPack = canonicalAppId !== pack.discordAppId ? { ...pack, discordAppId: canonicalAppId } : pack;
    arbitrator.attachGame(normalizedPack);
    logger.info('packs', 'Selected curated game in UI', {
      gameId: normalizedPack.gameId,
      cluster: normalizedPack.primaryCluster,
    });

    const meta = getDiscordMetadata(normalizedPack.gameId, canonicalAppId);
    const iconMatch =
      catalog.listAll().find((c) => c.id === canonicalAppId) ??
      catalog.search(meta?.discordName ?? normalizedPack.title, 3).find((c) => c.id === canonicalAppId) ??
      null;
    const resolvedIcon = resolveGameIconUrl(normalizedPack.gameId, canonicalAppId, iconMatch?.iconUrl ?? null);

    const existing = store
      .getGames(true)
      .find(
        (g) =>
          g.id === normalizedPack.gameId ||
          (canonicalAppId && repairDiscordAppId(g.clientId) === canonicalAppId)
      );
    if (existing) {
      const nextClientId = repairDiscordAppId(existing.clientId) || canonicalAppId;
      const nextIcon = resolveGameIconUrl(normalizedPack.gameId, nextClientId, existing.iconUrl) ?? resolvedIcon;
      if (!existing.enabled || nextClientId !== existing.clientId || nextIcon !== existing.iconUrl) {
        const updated = store.updateGame(existing.id, {
          enabled: true,
          clientId: nextClientId,
          iconUrl: nextIcon,
        });
        notifyGamesUpdated();
        return updated;
      }
      return existing;
    }

    const created = store.upsertGame(buildSavedGameFromPack(normalizedPack, resolvedIcon));
    notifyGamesUpdated();
    return created;
  });

  handleIpc('arbitrator:getState', () => arbitrator.getSnapshot());
  handleIpc('arbitrator:setManualLock', (_e, locked) => {
    logger.info('arbitrator', `Manual Lock ${locked ? 'enabled' : 'disabled'}`);
    return arbitrator.setManualLock(locked);
  });
  handleIpc('arbitrator:setManualActivity', async (_e, activityId, slots, lock, overrides) => {
    logger.info('arbitrator', 'Manual stage activity selected', { activityId, slots, lock: lock ?? false });
    const activeId = arbitrator.getSnapshot().activeGameId;
    const stubCoord = getStubCoordinator?.();
    if (activeId && stubCoord?.isEnabled()) {
      await stubCoord.startForManualSession(activeId);
    }
    return arbitrator.setManualActivity(activityId, slots, lock ?? false, overrides);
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
  handleIpc('window:minimize', () => minimizeMainWindow());
  handleIpc('window:toggleMaximize', () => toggleMaximizeMainWindow());
  handleIpc('window:close', () => closeMainWindow());
  handleIpc('window:isMaximized', () => isMainWindowMaximized());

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
