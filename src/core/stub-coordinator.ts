import { discoverDiscordPipes } from '../discord/pipe-discovery';
import { resolveStubExecutable } from '../games/executable-resolver';
import type { DiscordGameCatalog } from '../games/discord-catalog';
import type { LibraryStore } from '../games/library-store';
import type { StubCompatibilityTier, StubRuntimeState } from '../shared/stub-schema';
import { repairDiscordAppId } from '../shared/bundled-icons';
import { getDiscordMetadata, getExecutableBasename } from '../shared/discord-game-metadata';
import type { DiscoveredPipe } from '../shared/types';
import type { DossierRegistry } from './dossier-registry';
import type { StructuredLogger } from './logger';
import type { PackRegistry } from './pack-registry';
import type { PresenceManager } from './presence-manager';
import type { ProcessWatcher } from './process-watcher';
import type { StubProcessManager } from './stub-process-manager';
import { StubSafetyPolicy } from './stub-safety-policy';

export const HISTORY_ELIGIBLE_MS = 120_000;

export interface StubCoordinatorDeps {
  store: LibraryStore;
  catalog: DiscordGameCatalog;
  packRegistry: PackRegistry;
  dossierRegistry?: DossierRegistry;
  presence: PresenceManager;
  processWatcher: ProcessWatcher;
  stubManager: StubProcessManager;
  stubPolicy?: StubSafetyPolicy;
  logger: StructuredLogger;
  pipeDiscoverer?: () => Promise<DiscoveredPipe[]>;
  onStateChanged?: (state: StubRuntimeState) => void;
  now?: () => number;
}

export class StubCoordinator {
  private enabled = false;
  private multiDiscordClientWarning = false;
  private currentTier: StubCompatibilityTier = 'tier4_ipc_only';
  private blockReason: string | null = null;
  private availableExecutables: string[] = [];
  private selectedExecutable: string | null = null;
  private historyEligible = false;
  private eligibilityTimer: NodeJS.Timeout | null = null;
  private readonly policy: StubSafetyPolicy;
  private readonly nowFn: () => number;
  private readonly discoverPipes: () => Promise<DiscoveredPipe[]>;

  constructor(private readonly deps: StubCoordinatorDeps) {
    this.nowFn = deps.now ?? (() => Date.now());
    this.discoverPipes =
      deps.pipeDiscoverer ??
      (() => discoverDiscordPipes('1247227126416146462', { timeoutMs: 250 }));
    this.policy =
      deps.stubPolicy ??
      new StubSafetyPolicy({
        getActiveStubPid: () => this.deps.stubManager.getActiveStub()?.pid ?? null,
        getRunningExecutables: async () =>
          this.deps.processWatcher.getLastSnapshot().processes.map((p) => ({
            exeName: p.exeName,
            pid: p.pid,
          })),
        checkElevationMismatch: async () => this.deps.processWatcher.getLastSnapshot().elevationMismatch,
      });
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): StubRuntimeState {
    this.enabled = enabled;
    if (!enabled) {
      void this.stopStubOnly();
    }
    const state = this.getState();
    this.deps.onStateChanged?.(state);
    return state;
  }

  public async refreshPipeCount(clientId = '1247227126416146462'): Promise<boolean> {
    try {
      const pipes = await (this.deps.pipeDiscoverer
        ? this.deps.pipeDiscoverer()
        : discoverDiscordPipes(clientId, { timeoutMs: 250 }));
      this.multiDiscordClientWarning = pipes.length > 1;
    } catch {
      this.multiDiscordClientWarning = false;
    }
    return this.multiDiscordClientWarning;
  }

  public setExecutableOverride(appId: string, executableName: string | null): StubRuntimeState {
    const saved = this.deps.store.getGames(true).find((g) => g.clientId === appId || g.id === appId);
    if (saved) {
      this.deps.store.updateGame(saved.id, {
        stubOverrideExecutableName: executableName ?? undefined,
      });
    }
    this.selectedExecutable = executableName;
    this.inspectForApp(appId);
    const state = this.getState();
    this.deps.onStateChanged?.(state);
    return state;
  }

  public inspectForApp(appId: string) {
    const repairedId = repairDiscordAppId(appId) || appId;
    const saved = this.deps.store
      .getGames(true)
      .find((g) => g.id === appId || repairDiscordAppId(g.clientId) === repairedId);
    const pack =
      this.deps.packRegistry.resolveByGameId(appId)?.pack ??
      this.deps.packRegistry.listAllPacks().find((r) => repairDiscordAppId(r.pack.discordAppId) === repairedId)?.pack ??
      null;
    const dossier =
      this.deps.dossierRegistry?.getByPackId(appId) ??
      this.deps.dossierRegistry?.getFirstByAppId(repairedId) ??
      null;
    const gameKey = pack?.gameId ?? dossier?.packId ?? saved?.id ?? appId;
    const targetAppId = repairDiscordAppId(pack?.discordAppId ?? dossier?.appId ?? saved?.clientId) || repairedId;
    const meta = getDiscordMetadata(gameKey, targetAppId);
    const catMatch =
      this.deps.catalog.listAll().find((c) => c.id === targetAppId) ??
      this.deps.catalog.listAll().find((c) => c.name === (meta?.discordName ?? saved?.name));

    const mergedExecutables = [
      ...(catMatch?.executables ?? []),
      ...(meta?.executables ?? []),
    ];
    const fallbackExeNames = Array.from(
      new Set([
        ...(pack?.executables ?? []),
        ...(dossier?.processNames ?? []),
        ...(meta?.executables.map((e) => getExecutableBasename(e.name)) ?? []),
      ])
    );

    const resolved = resolveStubExecutable({
      titleOrPackId: gameKey,
      executables: mergedExecutables.length > 0 ? mergedExecutables : undefined,
      fallbackExeNames,
      overrideExecutableName: saved?.stubOverrideExecutableName,
    });

    this.currentTier = resolved.tier;
    this.availableExecutables = resolved.candidates.map((c) => c.relativePath);
    this.selectedExecutable = resolved.relativePath;
    return { resolved, saved, pack, dossier };
  }

  public async startForManualSession(gameIdOrAppId: string): Promise<StubRuntimeState> {
    const { resolved, saved, pack, dossier } = this.inspectForApp(gameIdOrAppId);
    const rawAppId = saved?.clientId || pack?.discordAppId || dossier?.appId || gameIdOrAppId;
    const appId = repairDiscordAppId(rawAppId) || rawAppId;
    await this.refreshPipeCount(appId);

    if (!this.enabled) {
      this.deps.presence.setBoundPid(null);
      this.blockReason = null;
      const state = this.getState();
      this.deps.onStateChanged?.(state);
      return state;
    }

    if (!this.deps.stubManager.isBinaryAvailable()) {
      this.blockReason = 'STUB_BINARY_MISSING';
      this.deps.presence.setBoundPid(null);
      const state = this.getState();
      this.deps.onStateChanged?.(state);
      return state;
    }

    const verdict = await this.policy.evaluate(appId, resolved);
    if (!verdict.allowed) {
      this.blockReason = verdict.blockReason;
      this.deps.presence.setBoundPid(null);
      this.deps.logger.info('stub', `Stub blocked (${verdict.blockReason})`, {
        appId,
        detail: verdict.detail,
      });
      const state = this.getState();
      this.deps.onStateChanged?.(state);
      return state;
    }

    const meta = await this.deps.stubManager.start(appId, resolved);
    this.blockReason = null;
    this.historyEligible = false;
    this.deps.processWatcher.setIgnoredPid(meta.pid);
    this.deps.presence.setBoundPid(meta.pid);
    this.startEligibilityTimer();

    this.deps.logger.info('stub', 'Started History Sync stub process', {
      appId,
      pid: meta.pid,
      stagedExePath: meta.stagedExePath,
      tier: resolved.tier,
    });

    const state = this.getState();
    this.deps.onStateChanged?.(state);
    return state;
  }

  public async stopConcurrent(): Promise<void> {
    this.clearEligibilityTimer();
    this.historyEligible = false;
    await Promise.allSettled([
      this.deps.presence.clearActivity(),
      this.deps.stubManager.stop(),
    ]);
    this.deps.processWatcher.setIgnoredPid(null);
    this.deps.presence.setBoundPid(null);
    this.deps.onStateChanged?.(this.getState());
  }

  public async stopStubOnly(): Promise<void> {
    this.clearEligibilityTimer();
    this.historyEligible = false;
    await this.deps.stubManager.stop();
    this.deps.processWatcher.setIgnoredPid(null);
    if (this.deps.presence.getBoundPid() !== null) {
      this.deps.presence.setBoundPid(null);
    }
    this.deps.onStateChanged?.(this.getState());
  }

  public async yieldToRealGame(realPid: number): Promise<void> {
    const active = this.deps.stubManager.getActiveStub();
    if (active && active.pid !== realPid) {
      this.clearEligibilityTimer();
      this.historyEligible = false;
      await this.deps.stubManager.stop();
      this.deps.processWatcher.setIgnoredPid(null);
      this.blockReason = 'REAL_GAME_RUNNING';
      this.deps.logger.info('stub', 'stub:yielded_to_real_game', {
        stoppedStubPid: active.pid,
        realPid,
        appId: active.appId,
      });
    }
    this.deps.presence.setBoundPid(realPid);
    this.deps.onStateChanged?.(this.getState());
  }

  public async clearCache(): Promise<{ clearedFiles: number }> {
    const res = await this.deps.stubManager.clearStubCache();
    this.deps.processWatcher.setIgnoredPid(null);
    this.deps.presence.setBoundPid(null);
    this.deps.onStateChanged?.(this.getState());
    return res;
  }

  public getState(): StubRuntimeState {
    const active = this.deps.stubManager.getActiveStub();
    const eligible = Boolean(
      active && (this.historyEligible || this.nowFn() - active.startedAtMs >= HISTORY_ELIGIBLE_MS)
    );
    return {
      enabled: this.enabled,
      active: active !== null,
      appId: active?.appId ?? null,
      pid: active?.pid ?? null,
      stagedExePath: active?.stagedExePath ?? null,
      startedAtMs: active?.startedAtMs ?? null,
      historyEligible: eligible,
      tier: this.currentTier,
      blockReason: this.blockReason,
      multiDiscordClientWarning: this.multiDiscordClientWarning,
      availableExecutables: this.availableExecutables,
      selectedExecutable: this.selectedExecutable,
    };
  }

  private startEligibilityTimer(): void {
    this.clearEligibilityTimer();
    this.eligibilityTimer = setTimeout(() => {
      this.eligibilityTimer = null;
      if (this.deps.stubManager.getActiveStub()) {
        this.historyEligible = true;
        this.deps.onStateChanged?.(this.getState());
      }
    }, HISTORY_ELIGIBLE_MS);
    this.eligibilityTimer.unref();
  }

  private clearEligibilityTimer(): void {
    if (this.eligibilityTimer) {
      clearTimeout(this.eligibilityTimer);
      this.eligibilityTimer = null;
    }
  }
}
