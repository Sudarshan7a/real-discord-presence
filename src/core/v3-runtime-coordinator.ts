import fs from 'node:fs';
import type { DiscordGameCatalog } from '../games/discord-catalog';
import type { LibraryStore } from '../games/library-store';
import { createClusterADetectors, type ClusterARegistry } from '../detectors/cluster-a';
import { ClusterBLogTailDetector } from '../detectors/cluster-b/log-rule-profiles';
import { createClusterCDetectors, type ClusterCRegistry } from '../detectors/cluster-c';
import type { VisionSupervisor } from '../detectors/cluster-d/vision-supervisor';
import type { DetectedGameState, GameActivityPack, VisualRoiRule } from '../shared/pack-schema';
import type { FocusSignal } from '../v4/audio/schemas';
import { repairDiscordAppId, resolveGameIconUrl } from '../shared/bundled-icons';
import { resolveIpcAssetRef } from '../shared/discord-assets';
import { getDiscordMetadata } from '../shared/discord-game-metadata';
import { dossierToActivityPack, savedGameToActivityPack } from '../shared/pack-fallback';
import type { DossierRegistry } from './dossier-registry';
import type { StubRuntimeState } from '../shared/stub-schema';
import type { ActivityPreset, DiscoveredPipe, SanitizedActivityPayload, SavedGame } from '../shared/types';
import { composeActivity } from '../shared/activity-composer';
import type { StructuredLogger } from './logger';
import type { PackRegistry } from './pack-registry';
import type { PresenceManager } from './presence-manager';
import type { ArbitratorSnapshot, PriorityArbitrator } from './priority-arbitrator';
import { ProcessWatcher, type ProcessSnapshotProvider, type ProcessWatcherSnapshot } from './process-watcher';
import { StubCoordinator } from './stub-coordinator';
import type { StubProcessManager } from './stub-process-manager';
import type { StubSafetyPolicy } from './stub-safety-policy';
import { UserPackWatcher } from './user-pack-watcher';

export interface V3CoordinatorOptions {
  store: LibraryStore;
  catalog: DiscordGameCatalog;
  packRegistry: PackRegistry;
  dossierRegistry?: DossierRegistry;
  arbitrator: PriorityArbitrator;
  presence: PresenceManager;
  visionSupervisor: VisionSupervisor;
  logger: StructuredLogger;
  userPacksDir: string;
  roiPacksPath?: string;
  pollIntervalMs?: number;
  startNetworkListeners?: boolean;
  processProvider?: ProcessSnapshotProvider;
  watcherSidecarPath?: string;
  stubManager?: StubProcessManager;
  stubPolicy?: StubSafetyPolicy;
  pipeDiscoverer?: () => Promise<DiscoveredPipe[]>;
  onStubStateChanged?: (state: StubRuntimeState) => void;
  onPacksReloaded?: () => void;
  onGamesUpdated?: () => void;
}

function truncateText(value: string, maxLen: number): string {
  const clean = value.trim();
  return clean.length > maxLen ? clean.slice(0, maxLen).trim() : clean;
}

export function buildSavedGameFromPack(pack: GameActivityPack, iconUrl: string | null): SavedGame {
  const presets: ActivityPreset[] = pack.activities.slice(0, 12).map((act) => {
    const composed = composeActivity({ pack, activityId: act.id });
    return {
      id: act.id,
      label: truncateText(act.label, 40) || act.id.slice(0, 40),
      details: truncateText(composed.payload.details || act.label, 128),
      state: truncateText(composed.payload.state || 'Playing', 128),
      activityType: composed.payload.type,
      statusDisplayType: act.statusDisplayType ?? 0,
      smallImage: act.assets.smallImage ? truncateText(act.assets.smallImage, 256) : undefined,
      smallText: composed.payload.assets?.small_text
        ? truncateText(composed.payload.assets.small_text, 128)
        : act.assets.smallText
          ? truncateText(act.assets.smallText, 128)
          : undefined,
      partySize: composed.payload.party?.size ?? (act.party ? [act.party.defaultCurrent, act.party.max] : undefined),
      durationMinutes: act.timestampPolicy === 'countdown' ? 25 : undefined,
    };
  });

  const tags = [pack.genre ?? 'general', pack.primaryCluster]
    .map((t) => truncateText(t, 24))
    .filter(Boolean);

  const first = presets[0];
  return {
    id: pack.gameId,
    name: truncateText(pack.title, 80) || pack.gameId,
    clientId: pack.discordAppId,
    iconUrl: iconUrl ? truncateText(iconUrl, 256) : null,
    defaultActivityType: first?.activityType ?? 0,
    defaultStatusDisplayType: first?.statusDisplayType ?? 0,
    smallImage: first?.smallImage ?? null,
    smallText: first?.smallText,
    source: 'catalog',
    tags,
    enabled: true,
    pinned: false,
    presets: presets.length > 0 ? presets : [{ id: 'default', label: 'In Game', details: truncateText(pack.title, 128), state: 'Playing' }],
  };
}

export class V3RuntimeCoordinator {
  private readonly processWatcher: ProcessWatcher;
  private readonly userPackWatcher: UserPackWatcher;
  private readonly clusterA: ClusterARegistry;
  private readonly clusterB: ClusterBLogTailDetector;
  private readonly clusterC: ClusterCRegistry;
  private readonly stubCoordinator: StubCoordinator | null;
  private readonly roiRulesByGame = new Map<string, VisualRoiRule[]>();
  private detectorTimer: NodeJS.Timeout | null = null;
  private latestProcessSnap: ProcessWatcherSnapshot | null = null;
  private lastElevationMismatch: boolean | null = null;
  private lastMatchedGameId: string | null = null;
  private started = false;

  constructor(private readonly opts: V3CoordinatorOptions) {
    this.loadRoiRules(opts.roiPacksPath);

    this.processWatcher = new ProcessWatcher(opts.packRegistry, opts.processProvider, {
      watcherSidecarPath: opts.watcherSidecarPath,
    });
    this.stubCoordinator = opts.stubManager
      ? new StubCoordinator({
          store: opts.store,
          catalog: opts.catalog,
          packRegistry: opts.packRegistry,
          dossierRegistry: opts.dossierRegistry,
          presence: opts.presence,
          processWatcher: this.processWatcher,
          stubManager: opts.stubManager,
          stubPolicy: opts.stubPolicy,
          logger: opts.logger,
          pipeDiscoverer: opts.pipeDiscoverer,
          onStateChanged: opts.onStubStateChanged,
        })
      : null;
    this.userPackWatcher = new UserPackWatcher(opts.userPacksDir, opts.packRegistry, {
      onReload: () => {
        this.opts.logger.info('packs', 'Hot-reloaded user override packs from disk');
        this.opts.onPacksReloaded?.();
      },
      onError: (err) => {
        this.opts.logger.warn('packs', 'UserPackWatcher reload error', {
          error: err instanceof Error ? err.message : String(err),
        });
      },
    });
    this.clusterA = createClusterADetectors();
    this.clusterB = new ClusterBLogTailDetector();
    this.clusterC = createClusterCDetectors({
      cfxLog: {
        onNativeRpcStateChange: (gameId, active) => {
          this.opts.logger.info('cluster-c', `Native Cfx RPC ${active ? 'active' : 'cleared'}`, { gameId });
          if (active && this.opts.arbitrator.getSnapshot().activeGameId === gameId) {
            const resolved = this.opts.packRegistry.resolveByGameId(gameId);
            if (resolved?.pack.nativeRpcPolicy.defaultYieldToNative) {
              this.opts.arbitrator.setYieldToNative(true);
            }
          }
        },
      },
    });
  }

  public async start(): Promise<void> {
    if (this.started) return;
    this.started = true;

    this.userPackWatcher.start();
    if (this.opts.startNetworkListeners !== false) {
      await this.clusterA.startAll().catch((err) => {
        this.opts.logger.warn('cluster-a', 'Cluster A passive listener warning', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }

    this.processWatcher.on('snapshot', (snap: ProcessWatcherSnapshot) => {
      void this.handleProcessSnapshot(snap);
    });
    this.processWatcher.start(this.opts.pollIntervalMs ?? 3000);

    this.detectorTimer = setInterval(() => {
      void this.pollActiveGameDetectors();
    }, this.opts.pollIntervalMs ?? 3000);
    this.detectorTimer.unref();

    this.opts.logger.info('v3-runtime', 'V3 Runtime Coordinator started', {
      loadedPacks: this.opts.packRegistry.listAllPacks().length,
      archetypes: this.opts.packRegistry.listArchetypes().length,
      sidecarInstalled: this.opts.visionSupervisor.isSidecarInstalled(),
    });
  }

  public async handleProcessSnapshot(snap: ProcessWatcherSnapshot): Promise<void> {
    this.latestProcessSnap = snap;

    if (snap.elevationMismatch !== this.lastElevationMismatch) {
      this.lastElevationMismatch = snap.elevationMismatch;
      this.opts.arbitrator.setElevationMismatch(snap.elevationMismatch);
      this.opts.logger.log(snap.elevationMismatch ? 'warn' : 'info', 'process', 'Elevation parity update', {
        elevationMismatch: snap.elevationMismatch,
      });
    }

    const matchedPack = snap.matchedPack?.pack ?? null;
    const isFocused = Boolean(snap.matchedProcess?.isFocused);

    if (matchedPack) {
      if (snap.matchedProcess && this.stubCoordinator) {
        await this.stubCoordinator.yieldToRealGame(snap.matchedProcess.pid);
      } else if (snap.matchedProcess) {
        this.opts.presence.setBoundPid(snap.matchedProcess.pid);
      }
      if (this.lastMatchedGameId !== matchedPack.gameId) {
        this.lastMatchedGameId = matchedPack.gameId;
        this.opts.logger.info('process', `Detected running V3 game: ${matchedPack.title}`, {
          gameId: matchedPack.gameId,
          cluster: matchedPack.primaryCluster,
          tier: snap.matchedPack?.tier,
          exe: snap.matchedProcess?.exeName,
          pid: snap.matchedProcess?.pid,
        });

        if (!this.opts.arbitrator.getSnapshot().manualLocked) {
          this.opts.arbitrator.attachGame(matchedPack);
        }

        const roiRules = matchedPack.detectorConfig?.visualSidecar?.roiRules ?? this.roiRulesByGame.get(matchedPack.gameId) ?? [];
        if (matchedPack.primaryCluster === 'D_PASSIVE_OCR') {
          this.opts.visionSupervisor.attachClusterDGame(matchedPack, roiRules, isFocused);
        }
      }

      if (matchedPack.primaryCluster === 'D_PASSIVE_OCR') {
        this.opts.visionSupervisor.setForegroundFocus(isFocused);
      }
      this.opts.arbitrator.handleFocusChange(isFocused);
      await this.pollPackDetectors(matchedPack, snap.matchedProcess?.windowTitle);
    } else if (this.lastMatchedGameId !== null) {
      this.opts.logger.info('process', `Foreground/running match ended: ${this.lastMatchedGameId}`);
      this.lastMatchedGameId = null;
      if (!this.opts.stubManager?.getActiveStub()) {
        this.opts.presence.setBoundPid(null);
      }
      this.opts.visionSupervisor.setForegroundFocus(false);
      this.opts.arbitrator.handleFocusChange(false);
    }
  }

  public getProcessWatcher(): ProcessWatcher {
    return this.processWatcher;
  }

  public getStubCoordinator(): StubCoordinator | null {
    return this.stubCoordinator;
  }

  public setFocusSignalListener(listener?: (signal: FocusSignal) => void): void {
    this.clusterA.valveGsi.setFocusSignalListener(listener);
  }

  public async pollActiveGameDetectors(): Promise<DetectedGameState | null> {
    const matchedPack = this.latestProcessSnap?.matchedPack?.pack;
    if (!matchedPack) return null;
    return this.pollPackDetectors(matchedPack, this.latestProcessSnap?.matchedProcess?.windowTitle);
  }

  public async pollPackDetectors(
    pack: GameActivityPack,
    windowTitle?: string
  ): Promise<DetectedGameState | null> {
    let detected: DetectedGameState | null = null;
    for (const plugin of this.clusterA.plugins) {
      if (plugin.gameIds.includes(pack.gameId)) {
        detected = await plugin.poll(pack);
        if (detected) break;
      }
    }
    if (!detected && this.clusterB.gameIds.includes(pack.gameId)) {
      detected = await this.clusterB.poll(pack);
    }
    if (!detected && pack.primaryCluster === 'C_WINDOW_MOD') {
      detected = await this.clusterC.pollGame(pack, { windowTitle });
    } else if (!detected && (pack.gameId === 'rocket-league' || pack.gameId === 'hytale')) {
      detected = await this.clusterC.pollGame(pack, { windowTitle });
    }

    if (detected) {
      this.opts.logger.debug('detector', `Detector emitted state for ${detected.gameId}`, {
        cluster: detected.cluster,
        priority: detected.priority,
        activityId: detected.activityId,
        slots: detected.slots,
        source: detected.sourceLabel,
      });
      if (detected.priority === 'NATIVE_YIELD') {
        this.opts.arbitrator.setYieldToNative(true);
      } else {
        this.opts.arbitrator.submitDetection(detected);
      }
    }
    return detected;
  }

  public resolvePackOrFallback(gameId: string): GameActivityPack | null {
    const resolved = this.opts.packRegistry.resolveByGameId(gameId);
    if (resolved) return resolved.pack;

    const dossier = this.opts.dossierRegistry?.getByPackId(gameId);
    if (dossier) return dossierToActivityPack(dossier);

    const saved =
      this.opts.store.getById(gameId) ??
      this.opts.store.getGames(true).find((g) => repairDiscordAppId(g.clientId) === repairDiscordAppId(gameId));
    if (saved) {
      const cat =
        this.opts.catalog.listAll().find((c) => c.id === repairDiscordAppId(saved.clientId)) ?? null;
      return savedGameToActivityPack(saved, cat);
    }

    const cat = this.opts.catalog.listAll().find((c) => c.id === repairDiscordAppId(gameId));
    if (cat) {
      const added = this.opts.store.addFromCatalog(cat);
      this.opts.onGamesUpdated?.();
      return savedGameToActivityPack(added, cat);
    }
    return null;
  }

  public async handleArbitratorPublish(payload: SanitizedActivityPayload, arbState: ArbitratorSnapshot): Promise<void> {
    if (!arbState.activeGameId) return;
    const pack = this.resolvePackOrFallback(arbState.activeGameId);
    if (!pack) return;

    const saved = this.ensureSavedGame(pack);
    this.opts.logger.info('arbitrator', `Publishing IPC for ${pack.gameId}`, {
      priority: arbState.activePriority,
      activityId: arbState.currentState?.activityId,
      details: payload.details,
      state: payload.state,
    });

    const snap = this.opts.presence.getSnapshot();
    const sameActive = snap.activeGameId === saved.id && (snap.status === 'active' || snap.status === 'connecting');
    const isCountdown = Boolean(payload.timestamps?.end && !payload.timestamps?.start);
    const countdownMinutes = isCountdown && payload.timestamps?.end
      ? Math.max(1, Math.min(1440, Math.round((payload.timestamps.end - Math.floor(Date.now() / 1000)) / 60)))
      : undefined;
    const resolvedLargeImage = resolveIpcAssetRef(payload.assets?.large_image, saved.clientId);
    const resolvedSmallImage = resolveIpcAssetRef(payload.assets?.small_image, saved.clientId);

    const commonOpts = {
      presetId: arbState.currentState?.activityId,
      activityType: payload.type,
      statusDisplayType: payload.status_display_type ?? 0,
      details: payload.details ?? '',
      detailsUrl: payload.details_url,
      state: payload.state ?? '',
      stateUrl: payload.state_url,
      largeImage: resolvedLargeImage,
      largeUrl: payload.assets?.large_url,
      smallImage: resolvedSmallImage,
      smallText: payload.assets?.small_text,
      smallUrl: payload.assets?.small_url,
      partySize: payload.party?.size,
      buttons: payload.buttons,
      ...(isCountdown ? { timerMode: 'countdown' as const, countdownMinutes } : {}),
    };
    if (sameActive) {
      await this.opts.presence.updateActivity(commonOpts);
    } else {
      await this.opts.presence.turnOn({
        gameId: saved.id,
        ...commonOpts,
      });
    }
  }

  public async handleArbitratorClear(): Promise<void> {
    const snap = this.opts.presence.getSnapshot();
    if (!snap.activeGameId) return;
    this.opts.logger.info('arbitrator', 'Clearing active Discord presence (Native Yield or Grace Expiry)', {
      prevGameId: snap.activeGameId,
    });
    await this.opts.presence.turnOff();
  }

  public ensureSavedGame(pack: GameActivityPack): SavedGame {
    const appId = repairDiscordAppId(pack.discordAppId) || pack.discordAppId;
    const meta = getDiscordMetadata(pack.gameId, appId);
    const catalogMatch =
      this.opts.catalog.listAll().find((c) => c.id === appId) ??
      this.opts.catalog.search(meta?.discordName ?? pack.title, 3).find((c) => c.id === appId) ??
      null;
    const resolvedIcon = resolveGameIconUrl(pack.gameId, appId, catalogMatch?.iconUrl ?? null);

    const existing = this.opts.store
      .getGames(true)
      .find((g) => g.id === pack.gameId || (appId && repairDiscordAppId(g.clientId) === appId));
    if (existing) {
      const nextClientId = repairDiscordAppId(existing.clientId) || appId;
      const nextIcon = resolveGameIconUrl(pack.gameId, nextClientId, existing.iconUrl) ?? resolvedIcon;
      if (!existing.enabled || nextClientId !== existing.clientId || nextIcon !== existing.iconUrl) {
        const updated = this.opts.store.updateGame(existing.id, {
          enabled: true,
          clientId: nextClientId,
          iconUrl: nextIcon,
        });
        this.opts.onGamesUpdated?.();
        return updated;
      }
      return existing;
    }
    const normalizedPack = appId !== pack.discordAppId ? { ...pack, discordAppId: appId } : pack;
    const saved = this.opts.store.upsertGame(buildSavedGameFromPack(normalizedPack, resolvedIcon));
    this.opts.onGamesUpdated?.();
    return saved;
  }

  public async dispose(): Promise<void> {
    this.started = false;
    if (this.detectorTimer) {
      clearInterval(this.detectorTimer);
      this.detectorTimer = null;
    }
    this.processWatcher.stop();
    this.userPackWatcher.stop();
    this.opts.visionSupervisor.dispose();
    await this.stubCoordinator?.stopStubOnly().catch(() => {});
    await this.clusterA.disposeAll().catch(() => {});
  }

  public async shutdown(): Promise<void> {
    if (this.stubCoordinator) {
      await this.stubCoordinator.stopConcurrent().catch(() => {});
    }
    await this.dispose();
  }

  private loadRoiRules(roiPacksPath?: string): void {
    if (!roiPacksPath || !fs.existsSync(roiPacksPath)) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(roiPacksPath, 'utf8')) as {
        games?: Record<string, VisualRoiRule[]>;
      };
      if (parsed.games) {
        for (const [gameId, rules] of Object.entries(parsed.games)) {
          this.roiRulesByGame.set(gameId, rules);
        }
      }
    } catch (err) {
      this.opts.logger.warn('vision', 'Failed to parse starter ROI packs JSON', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
