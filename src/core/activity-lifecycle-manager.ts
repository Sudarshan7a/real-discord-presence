import {
  DEFAULT_SETTLE_GAP_MS,
  DriverModeSchema,
  GameLaunchDescriptorSchema,
  HISTORY_ELIGIBLE_MS,
  RpcActivityFrameSchema,
  type ActiveEngineId,
  type DriverMode,
  type GameLaunchDescriptor,
  type LifecycleSnapshot,
  type LifecycleStatus,
  type NativeBlockReason,
  type RpcActivityFrame,
} from '../shared/native-driver-schema';
import type {
  ActivityLifecycleManagerOptions,
  DriverSelectionResult,
  NativeDetectionDriver,
} from './native-detection-driver';

export type { ActivityLifecycleManagerOptions } from './native-detection-driver';

const AUTO_PRECEDENCE: readonly ActiveEngineId[] = ['console_bridge', 'win32_stub', 'ipc_only'];

export class ActivityLifecycleManager {
  private readonly drivers = new Map<ActiveEngineId, NativeDetectionDriver>();
  private readonly settleGapMs: number;
  private readonly historyEligibleMs: number;
  private readonly monoNow: () => number;
  private readonly wallNow: () => number;
  private mode: DriverMode;
  private status: LifecycleStatus = 'idle';
  private activeDriver: NativeDetectionDriver | null = null;
  private activeGame: GameLaunchDescriptor | null = null;
  private activePid: number | null = null;
  private startedAtMs: number | null = null;
  private startedMonoMs: number | null = null;
  private historyEligible = false;
  private eligibilityTimer: NodeJS.Timeout | null = null;
  private blockReason: NativeBlockReason | null = null;
  private detail: string | null = null;
  private multiDiscordWarning = false;
  private allowSteamAcfStaging = false;
  private disposed = false;
  private opQueue: Promise<void> = Promise.resolve();

  constructor(private readonly opts: ActivityLifecycleManagerOptions) {
    for (const drv of opts.drivers) this.drivers.set(drv.id, drv);
    this.mode = DriverModeSchema.parse(opts.initialMode ?? 'auto');
    this.settleGapMs = Math.max(0, opts.settleGapMs ?? DEFAULT_SETTLE_GAP_MS);
    this.historyEligibleMs = Math.max(1, opts.historyEligibleMs ?? HISTORY_ELIGIBLE_MS);
    this.monoNow = opts.monotonicNow ?? (() => performance.now());
    this.wallNow = opts.wallNow ?? (() => Date.now());
  }

  public getMode(): DriverMode { return this.mode; }

  public setEnvironmentFlags(flags: { multiDiscordWarning?: boolean; allowSteamAcfStaging?: boolean }): void {
    if (flags.multiDiscordWarning !== undefined) this.multiDiscordWarning = flags.multiDiscordWarning;
    if (flags.allowSteamAcfStaging !== undefined) this.allowSteamAcfStaging = flags.allowSteamAcfStaging;
    this.emitSnapshot();
  }

  public setMode(mode: DriverMode): Promise<LifecycleSnapshot> {
    const parsed = DriverModeSchema.parse(mode);
    return this.enqueue(async () => { this.mode = parsed; this.emitSnapshot(); return this.getSnapshot(); });
  }

  public startGame(game: GameLaunchDescriptor, rpc: RpcActivityFrame | null): Promise<LifecycleSnapshot> {
    return this.enqueue(() => this.launchOrSwitch(game, rpc, false));
  }

  public switchGame(game: GameLaunchDescriptor, rpc: RpcActivityFrame | null): Promise<LifecycleSnapshot> {
    return this.enqueue(() => this.launchOrSwitch(game, rpc, true));
  }

  public updateRpc(rpc: RpcActivityFrame | null): Promise<LifecycleSnapshot> {
    const parsedRpc = rpc ? RpcActivityFrameSchema.parse(rpc) : null;
    return this.enqueue(async () => {
      if (this.disposed || !this.activeDriver || !this.activeGame || this.status !== 'active') return this.getSnapshot();
      await this.activeDriver.updateRpc(parsedRpc);
      await this.opts.presence.bindApplication?.(this.activeGame.applicationId, this.activePid, parsedRpc);
      return this.getSnapshot();
    });
  }

  public stopSession(): Promise<LifecycleSnapshot> {
    return this.enqueue(async () => {
      await this.teardownCurrent(false);
      this.status = 'stopped';
      this.blockReason = null;
      this.detail = null;
      this.emitSnapshot();
      return this.getSnapshot();
    });
  }

  public onRealGameDetected(realPid: number, packId: string): Promise<LifecycleSnapshot> {
    return this.enqueue(async () => {
      if (this.disposed || !Number.isInteger(realPid) || realPid <= 0 || this.activePid === realPid) return this.getSnapshot();
      const stoppedPid = this.activePid;
      const stoppedPackId = this.activeGame?.packId ?? packId;
      const hadDriver = this.activeDriver !== null;
      if (this.activeDriver) await this.activeDriver.stop().catch(() => {});
      this.resetSessionState();
      this.opts.processWatcher.setIgnoredPid(null);
      this.opts.presence.setBoundPid(realPid);
      if (hadDriver) {
        this.opts.logger?.info('native', 'native:yielded_to_real_game', { packId, stoppedPackId, realPid, stoppedPid });
      }
      this.activePid = realPid;
      this.status = 'yielded';
      this.blockReason = 'REAL_GAME_RUNNING';
      this.detail = `Yielded to real game (${packId}, PID ${realPid}).`;
      this.emitSnapshot();
      return this.getSnapshot();
    });
  }

  public shutdown(): Promise<void> {
    this.disposed = true;
    return this.enqueue(async () => {
      await this.teardownCurrent(false);
      this.status = 'stopped';
      this.blockReason = null;
      this.detail = null;
      this.emitSnapshot();
    });
  }

  public getSnapshot(): LifecycleSnapshot {
    const elapsed = this.startedMonoMs !== null ? this.monoNow() - this.startedMonoMs : 0;
    const eligible = Boolean(
      this.activeGame && this.status === 'active' && (this.historyEligible || elapsed >= this.historyEligibleMs)
    );
    return {
      mode: this.mode,
      activeEngine: this.activeDriver?.id ?? null,
      status: this.status,
      activeGame: this.activeGame ? { ...this.activeGame } : null,
      pid: this.activePid,
      startedAtMs: this.startedAtMs,
      historyEligible: eligible,
      blockReason: this.blockReason,
      detail: this.detail,
      multiDiscordWarning: this.multiDiscordWarning,
      allowSteamAcfStaging: this.allowSteamAcfStaging,
      drivers: Array.from(this.drivers.values()).map((d) => d.getStatus()),
    };
  }

  private async launchOrSwitch(rawGame: GameLaunchDescriptor, rawRpc: RpcActivityFrame | null, forceRestart: boolean): Promise<LifecycleSnapshot> {
    if (this.disposed) throw new Error('ActivityLifecycleManager has been shut down.');
    const game = GameLaunchDescriptorSchema.parse(rawGame);
    const rpc = rawRpc ? RpcActivityFrameSchema.parse(rawRpc) : null;
    const selection = await this.selectDriver(game);
    const nextDriver = selection.engineId ? (this.drivers.get(selection.engineId) ?? null) : null;
    if (!forceRestart && nextDriver && this.status === 'active' && this.activeDriver?.id === nextDriver.id &&
        this.activeGame?.packId === game.packId && this.activeGame?.applicationId === game.applicationId) {
      await this.activeDriver.updateRpc(rpc);
      await this.opts.presence.bindApplication?.(game.applicationId, this.activePid, rpc);
      return this.getSnapshot();
    }
    const hadActive = this.activeDriver !== null || this.status === 'active' || this.status === 'yielded';
    await this.teardownCurrent(hadActive);
    if (!nextDriver) {
      this.status = 'error';
      this.blockReason = selection.blockReason ?? 'NO_NATIVE_SIGNATURE';
      this.detail = selection.detail ?? `No available driver for mode "${this.mode}".`;
      this.emitSnapshot();
      return this.getSnapshot();
    }
    try {
      const { pid } = await nextDriver.start(game, rpc);
      this.activeDriver = nextDriver;
      this.activeGame = game;
      this.activePid = pid;
      this.status = 'active';
      this.blockReason = selection.blockReason ?? null;
      this.detail = selection.detail ?? null;
      this.startedAtMs = this.wallNow();
      this.startedMonoMs = this.monoNow();
      this.historyEligible = false;
      this.opts.processWatcher.setIgnoredPid(pid);
      this.opts.presence.setBoundPid(pid);
      await this.opts.presence.bindApplication?.(game.applicationId, pid, rpc);
      this.startEligibilityTimer();
      this.emitSnapshot();
      return this.getSnapshot();
    } catch (err) {
      await nextDriver.stop().catch(() => {});
      this.resetSessionState();
      this.opts.processWatcher.setIgnoredPid(null);
      this.opts.presence.setBoundPid(null);
      this.status = 'error';
      this.blockReason = 'STAGING_ERROR';
      this.detail = err instanceof Error ? err.message : String(err);
      this.emitSnapshot();
      throw err;
    }
  }

  private async selectDriver(game: GameLaunchDescriptor): Promise<DriverSelectionResult> {
    if (this.opts.driverSelector) return await this.opts.driverSelector({ game, mode: this.mode, drivers: this.drivers });
    if (this.mode !== 'auto') {
      const direct = this.drivers.get(this.mode);
      if (direct?.isAvailable()) return { engineId: direct.id };
      const ipc = this.drivers.get('ipc_only');
      if (ipc?.isAvailable()) return { engineId: ipc.id, detail: `${this.mode} unavailable; fell back to IPC-only.` };
      return { engineId: null, detail: `Requested driver ${this.mode} is unavailable.` };
    }
    for (const id of AUTO_PRECEDENCE) {
      const candidate = this.drivers.get(id);
      if (candidate?.isAvailable()) return { engineId: id };
    }
    return { engineId: null, detail: 'No native detection driver available.' };
  }

  private async teardownCurrent(waitSettleGap: boolean): Promise<void> {
    const prevDriver = this.activeDriver;
    const hadSession = prevDriver !== null || this.activeGame !== null || this.activePid !== null;
    this.resetSessionState();
    if (hadSession) await this.opts.presence.clearActivity().catch(() => {});
    if (prevDriver) await prevDriver.stop().catch(() => {});
    if (hadSession) { this.opts.presence.setBoundPid(null); this.opts.processWatcher.setIgnoredPid(null); }
    if (waitSettleGap && this.settleGapMs > 0) await new Promise((r) => setTimeout(r, this.settleGapMs));
  }

  private resetSessionState(): void {
    this.clearEligibilityTimer();
    this.historyEligible = false;
    this.startedAtMs = null;
    this.startedMonoMs = null;
    this.activeDriver = null;
    this.activeGame = null;
    this.activePid = null;
  }

  private startEligibilityTimer(): void {
    this.clearEligibilityTimer();
    this.eligibilityTimer = setTimeout(() => {
      this.eligibilityTimer = null;
      if (this.activeGame && this.status === 'active') { this.historyEligible = true; this.emitSnapshot(); }
    }, this.historyEligibleMs);
    this.eligibilityTimer.unref();
  }

  private clearEligibilityTimer(): void {
    if (this.eligibilityTimer) { clearTimeout(this.eligibilityTimer); this.eligibilityTimer = null; }
  }

  private emitSnapshot(): void { this.opts.onSnapshotChanged?.(this.getSnapshot()); }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.opQueue.then(task, task);
    this.opQueue = next.then(() => undefined, () => undefined);
    return next;
  }
}
