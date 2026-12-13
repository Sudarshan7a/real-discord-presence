import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BrowserWindow } from 'electron';
import { composeActivity } from '../../src/core/activity-composer';
import type { StructuredLogger } from '../../src/core/logger';
import type { PackRegistry } from '../../src/core/pack-registry';
import type { PriorityArbitrator } from '../../src/core/priority-arbitrator';
import type { VisionSupervisor } from '../../src/detectors/cluster-d/vision-supervisor';
import type { DiscordGameCatalog } from '../../src/games/discord-catalog';
import type { LibraryStore } from '../../src/games/library-store';
import type { ActivityPreset, SavedGame } from '../../src/shared/types';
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

function packToSavedGame(
  pack: NonNullable<ReturnType<PackRegistry['resolveByGameId']>>['pack'],
  iconUrl: string | null
): SavedGame {
  const presets: ActivityPreset[] = pack.activities.slice(0, 12).map((act) => {
    const composed = composeActivity({ pack, activityId: act.id });
    return {
      id: act.id,
      label: act.label,
      details: composed.payload.details || act.label,
      state: composed.payload.state || 'Playing',
      activityType: composed.payload.type,
      statusDisplayType: act.statusDisplayType ?? 0,
      smallImage: act.assets.smallImage ?? undefined,
      smallText: composed.payload.assets?.small_text ?? act.assets.smallText,
      partySize: composed.payload.party?.size ?? (act.party ? [act.party.defaultCurrent, act.party.max] : undefined),
      durationMinutes: act.timestampPolicy === 'countdown' ? 25 : undefined,
    };
  });

  const first = presets[0];
  return {
    id: pack.gameId,
    name: pack.title,
    clientId: pack.discordAppId,
    iconUrl,
    defaultActivityType: first?.activityType ?? 0,
    defaultStatusDisplayType: first?.statusDisplayType ?? 0,
    smallImage: first?.smallImage ?? null,
    smallText: first?.smallText,
    source: 'catalog',
    tags: [pack.genre ?? 'general', pack.primaryCluster],
    enabled: true,
    pinned: false,
    presets:
      presets.length > 0
        ? presets
        : [{ id: 'default', label: 'In Game', details: pack.title, state: 'Playing' }],
  };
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
    if (!resolved) {
      throw new Error(`Unknown V3 pack: ${gameId}`);
    }
    const pack = resolved.pack;
    arbitrator.attachGame(pack);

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
    const saved = store.upsertGame(packToSavedGame(pack, iconMatch?.iconUrl ?? null));
    logger.info('packs', 'Added V3 pack to library', { gameId: pack.gameId, clientId: pack.discordAppId });
    notifyGamesUpdated();
    return saved;
  });

  handleIpc('arbitrator:getState', () => arbitrator.getSnapshot());
  handleIpc('arbitrator:setManualLock', (_e, locked) => arbitrator.setManualLock(locked));
  handleIpc('arbitrator:setYieldToNative', (_e, yieldNative) => arbitrator.setYieldToNative(yieldNative));
  handleIpc('arbitrator:applySuggestion', () => arbitrator.applyPendingSuggestion());
  handleIpc('window:setMiniMode', (_e, enabled) => setMiniMode(enabled));
  handleIpc('window:setAlwaysOnTop', (_e, alwaysOnTop) => setWindowAlwaysOnTop(alwaysOnTop));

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
    return out;
  });

  handleIpc('wizards:installValveGsi', (_e, game) => installValveGsiConfig(getMainWindow(), game));
  handleIpc('wizards:checkForzaLoopback', () => checkForzaUwpLoopback());
  handleIpc('wizards:checkElevationParity', async () => {
    const res = await checkAdminElevationParity();
    arbitrator.setElevationMismatch(res.mismatch);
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
