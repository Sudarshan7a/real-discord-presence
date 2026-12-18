import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, clipboard, dialog, ipcMain, IpcMainInvokeEvent, shell } from 'electron';
import { buildDebugBundle } from '../../src/core/debug-bundle';
import type { StructuredLogger } from '../../src/core/logger';
import type { PresenceManager } from '../../src/core/presence-manager';
import type { StubCoordinator } from '../../src/core/stub-coordinator';
import { discoverDiscordPipes } from '../../src/discord/pipe-discovery';
import type { AssetInspector } from '../../src/games/asset-inspector';
import { parseCrpXml } from '../../src/games/crp-importer';
import type { DiscordGameCatalog } from '../../src/games/discord-catalog';
import { validateImageInput } from '../../src/games/image-validator';
import type { LibraryStore } from '../../src/games/library-store';
import { getSmallBadgePresets } from '../../src/games/small-badges';
import type { IpcInvokeChannel, IpcInvokeMap } from '../../src/shared/ipc-contract';
import type { HotkeyManager } from './hotkeys';

export function handleIpc<C extends IpcInvokeChannel>(
  channel: C,
  handler: (
    event: IpcMainInvokeEvent,
    ...args: IpcInvokeMap[C]['args']
  ) => Promise<IpcInvokeMap[C]['result']> | IpcInvokeMap[C]['result']
): void {
  ipcMain.handle(channel, (event, ...rawArgs) =>
    handler(event, ...(rawArgs as IpcInvokeMap[C]['args']))
  );
}

export interface IpcHandlerDependencies {
  store: LibraryStore;
  catalog: DiscordGameCatalog;
  assetInspector: AssetInspector;
  presence: PresenceManager;
  hotkeys: HotkeyManager;
  logger: StructuredLogger;
  getMainWindow: () => BrowserWindow | null;
  notifyGamesUpdated: () => void;
  getStubCoordinator?: () => StubCoordinator | null;
}

export function registerIpcHandlers(deps: IpcHandlerDependencies): void {
  const { store, catalog, assetInspector, presence, hotkeys, logger, getMainWindow, notifyGamesUpdated, getStubCoordinator } = deps;

  handleIpc('games:list', (_e, includeHidden) => store.getGames(includeHidden ?? true));

  handleIpc('games:addCatalog', (_e, game) => {
    const saved = store.addFromCatalog(game);
    logger.info('games', 'Added catalog game', { id: saved.id, clientId: saved.clientId });
    notifyGamesUpdated();
    return saved;
  });

  handleIpc('games:addCustom', (_e, input) => {
    const saved = store.addCustomGame({ ...input, source: 'custom' });
    logger.info('games', 'Added custom game', { id: saved.id, clientId: saved.clientId });
    notifyGamesUpdated();
    return saved;
  });

  handleIpc('games:update', (_e, id, patch) => {
    const updated = store.updateGame(id, patch);
    notifyGamesUpdated();
    return updated;
  });

  handleIpc('games:remove', async (_e, id) => {
    if (presence.getSnapshot().activeGameId === id) {
      await presence.turnOff();
    }
    store.removeGame(id);
    logger.info('games', 'Removed game', { id });
    notifyGamesUpdated();
  });

  handleIpc('games:duplicate', (_e, id) => {
    const duplicated = store.duplicateGame(id);
    logger.info('games', 'Duplicated game', { sourceId: id, newId: duplicated.id });
    notifyGamesUpdated();
    return duplicated;
  });

  handleIpc('games:addPreset', (_e, gameId, preset) => {
    const updated = store.addPreset(gameId, preset);
    notifyGamesUpdated();
    return updated;
  });

  handleIpc('games:removePreset', (_e, gameId, presetId) => {
    const updated = store.removePreset(gameId, presetId);
    notifyGamesUpdated();
    return updated;
  });

  handleIpc('catalog:search', (_e, query) => catalog.search(query, 35));
  handleIpc('catalog:listAll', () => catalog.listAll());
  handleIpc('catalog:status', () => catalog.getStatus());
  handleIpc('catalog:resolveIcon', (_e, appId) => catalog.resolveAppIcon(appId));
  handleIpc('catalog:refresh', async () => {
    const status = await catalog.refresh();
    const resolvedCount = store.resolveFromCatalog(catalog);
    if (resolvedCount > 0) notifyGamesUpdated();
    logger.info('catalog', 'Catalog refreshed', {
      totalGames: status.totalGames,
      resolvedCount,
    });
    return { status, resolvedCount };
  });

  handleIpc('assets:listForApp', (_e, appId, forceRefresh) =>
    assetInspector.listForApp(appId, forceRefresh ?? false)
  );
  handleIpc('assets:validateUrl', (_e, input) => validateImageInput(input));
  handleIpc('assets:smallBadges', () => getSmallBadgePresets());

  handleIpc('presence:get', () => presence.getSnapshot());
  handleIpc('presence:turnOn', async (_e, opts) => {
    const stubCoord = getStubCoordinator?.();
    if (stubCoord?.isEnabled()) {
      await stubCoord.startForManualSession(opts.gameId);
    }
    return presence.turnOn(opts);
  });
  handleIpc('presence:update', (_e, opts) => presence.updateActivity(opts));
  handleIpc('presence:turnOff', async () => {
    const stubCoord = getStubCoordinator?.();
    if (stubCoord) {
      await stubCoord.stopConcurrent();
      return presence.getSnapshot();
    }
    return presence.turnOff();
  });
  handleIpc('presence:toggleAfk', () => presence.toggleAfk());
  handleIpc('presence:resume', () => presence.resume());

  handleIpc('ipc:discoverPipes', () => {
    const probeClientId =
      store.getGames(true).find((g) => /^\d{17,20}$/.test(g.clientId))?.clientId ??
      '1247227126416146462';
    return discoverDiscordPipes(probeClientId);
  });

  handleIpc('hotkeys:update', (_e, patch) => hotkeys.updateHotkeys(patch));

  handleIpc('settings:get', () => store.getSettings());
  handleIpc('settings:update', (_e, patch) => {
    const prev = store.getSettings();
    const updated = store.updateSettings(patch);
    if (patch.startWithWindows !== undefined && app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: updated.startWithWindows });
    }
    if (patch.preferredPipeIndex !== undefined && patch.preferredPipeIndex !== prev.preferredPipeIndex) {
      presence.reconnectPreferredPipe().catch(() => {});
    }
    return updated;
  });

  handleIpc('diagnostics:logs', () => {
    const fileEntries = logger.getEntries().map((e) => ({
      at: e.at,
      level: (e.level === 'error' ? 'error' : e.level === 'warn' ? 'warn' : 'info') as 'info' | 'warn' | 'error',
      message: `[${e.scope}] ${e.message}`,
    }));
    const merged = [...presence.getLogs(), ...fileEntries]
      .sort((a, b) => b.at - a.at)
      .slice(0, 120);
    return merged;
  });
  handleIpc('diagnostics:getTrace', () => presence.getIpcTrace());

  handleIpc('diagnostics:copyDebugBundle', () => {
    const bundle = buildDebugBundle({
      appVersion: app.getVersion(),
      catalog: catalog.getStatus(),
      session: presence.getSnapshot(),
      settings: store.getSettings(),
      recentIpcFrames: presence.getIpcTrace(),
      recentLogs: logger.getEntries(),
    });
    clipboard.writeText(JSON.stringify(bundle, null, 2));
    return { copied: true };
  });

  handleIpc('diagnostics:openLogsFolder', async () => {
    const logsDir = path.dirname(logger.getLogPath());
    fs.mkdirSync(logsDir, { recursive: true });
    const err = await shell.openPath(logsDir);
    return { opened: err === '' };
  });

  handleIpc('library:export', async () => {
    const win = getMainWindow();
    if (!win) return { saved: false };
    const result = await dialog.showSaveDialog(win, {
      title: 'Export Game Library Pack',
      defaultPath: 'game-presence-pack.json',
      filters: [{ name: 'JSON Files', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { saved: false };
    fs.writeFileSync(result.filePath, store.exportGamePack(), 'utf8');
    logger.info('library', 'Exported library pack JSON', { path: result.filePath });
    return { saved: true, path: result.filePath };
  });

  handleIpc('library:exportGame', async (_e, gameId) => {
    const win = getMainWindow();
    const game = store.getById(gameId);
    if (!win || !game) return { saved: false };
    const result = await dialog.showSaveDialog(win, {
      title: `Export ${game.name} Pack`,
      defaultPath: `${game.id}-pack.json`,
      filters: [{ name: 'JSON Files', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { saved: false };
    fs.writeFileSync(result.filePath, store.exportGamePack([gameId]), 'utf8');
    logger.info('library', 'Exported single game pack', { gameId, path: result.filePath });
    return { saved: true, path: result.filePath };
  });

  handleIpc('library:import', async () => {
    const win = getMainWindow();
    if (!win) return { imported: false, added: 0, updated: 0 };
    const result = await dialog.showOpenDialog(win, {
      title: 'Import Game Library or Pack',
      filters: [{ name: 'JSON Files', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (result.canceled || !result.filePaths[0]) {
      return { imported: false, added: 0, updated: 0 };
    }
    const raw = fs.readFileSync(result.filePaths[0], 'utf8');
    const counts = store.importGamePack(raw);
    logger.info('library', 'Imported library pack JSON', counts);
    notifyGamesUpdated();
    return { imported: true, added: counts.added, updated: counts.updated };
  });

  handleIpc('library:importCrp', async () => {
    const win = getMainWindow();
    if (!win) return { imported: false };
    const result = await dialog.showOpenDialog(win, {
      title: 'Import CustomRP (.crp) Preset',
      filters: [{ name: 'CustomRP Preset', extensions: ['crp', 'xml'] }],
      properties: ['openFile'],
    });
    if (result.canceled || !result.filePaths[0]) {
      return { imported: false };
    }
    try {
      const raw = fs.readFileSync(result.filePaths[0], 'utf8');
      const parsed = parseCrpXml(raw, result.filePaths[0]);
      const saved = store.upsertGame(parsed);
      logger.info('library', 'Imported CustomRP .crp preset', { id: saved.id, clientId: saved.clientId });
      notifyGamesUpdated();
      return { imported: true, game: saved };
    } catch (err) {
      return {
        imported: false,
        error: err instanceof Error ? err.message : 'Failed to import .crp file.',
      };
    }
  });
}
