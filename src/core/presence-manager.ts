import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { HardenedDiscordIpc, type DiscordIpcOptions } from '../discord/ipc-client';
import type { LibraryStore } from '../games/library-store';
import type { StructuredLogger } from './logger';
import { DiscordIpcError } from '../shared/errors';
import type {
  DiagnosticEvent,
  IpcTraceEntry,
  PauseReason,
  SanitizedActivityPayload,
  SavedGame,
  SessionSnapshot,
  TimerMode,
  TurnOnOptions,
  UpdateActivityOptions,
} from '../shared/types';
import { buildPresencePayload, computeSessionTimestamps } from './activity-builder';
import { ConflictWatcher } from './conflict-watcher';
import { isWithinQuietHours, shouldTriggerIdleAfk } from './privacy-guard';
import { getNextScenarioStep } from './scenario-runner';
import { usesDynamicTimeToken } from './template-engine';

const MIN_UPDATE_INTERVAL_MS = 15_500;
const MAX_DIAGNOSTIC_LOGS = 30;
const DYNAMIC_TIME_REFRESH_MS = 60_000;

export interface NativeBridgeTransport {
  isConnected(): boolean;
  publish(game: SavedGame, payload: SanitizedActivityPayload, snapshot: SessionSnapshot): Promise<void>;
  clear(): Promise<void>;
}

export interface PresenceManagerOptions {
  ipc?: HardenedDiscordIpc;
  ipcOptions?: DiscordIpcOptions;
  conflictWatcher?: ConflictWatcher;
  logger?: StructuredLogger;
  nativeBridge?: NativeBridgeTransport;
  now?: () => number;
}

export class PresenceManager extends EventEmitter {
  private readonly ipc: HardenedDiscordIpc;
  private readonly conflictWatcher: ConflictWatcher;
  private readonly logger?: StructuredLogger;
  private nativeBridge: NativeBridgeTransport | null = null;
  private readonly nowFn: () => number;
  private activeGame: SavedGame | null = null;
  private boundPid: number | null = null;
  private lastPushAt = 0;
  private flushTimer: NodeJS.Timeout | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private rotateTimer: NodeJS.Timeout | null = null;
  private timeRefreshTimer: NodeJS.Timeout | null = null;
  private conflictTimer: NodeJS.Timeout | null = null;
  private reconnectAttempt = 0;
  private sessionGen = 0;
  private lastSentDigest: string | null = null;
  private opQueue: Promise<void> = Promise.resolve();
  private logs: DiagnosticEvent[] = [];

  private snapshot: SessionSnapshot = {
    status: 'idle',
    pauseReason: 'none',
    activeGameId: null,
    activeGameName: null,
    activePresetId: null,
    pipeIndex: -1,
    lastAckMs: null,
    activityType: 0,
    statusDisplayType: 0,
    details: '',
    state: '',
    timerMode: 'elapsed',
    offsetMinutes: 0,
    countdownMinutes: 25,
    startTimestamp: null,
    endTimestamp: null,
    rateLimitUntil: null,
    autoRotate: false,
    autoRotateMinutes: 3,
  };

  constructor(private readonly store: LibraryStore, options: PresenceManagerOptions = {}) {
    super();
    this.ipc = options.ipc ?? new HardenedDiscordIpc(options.ipcOptions);
    this.conflictWatcher = options.conflictWatcher ?? new ConflictWatcher();
    this.logger = options.logger;
    this.nativeBridge = options.nativeBridge ?? null;
    this.nowFn = options.now ?? (() => Date.now());

    this.ipc.on('disconnected', () => {
      if (this.activeGame && this.snapshot.status !== 'paused') {
        this.lastSentDigest = null;
        this.log('warn', 'Discord IPC pipe disconnected. Scheduling auto-reconnect...');
        this.snapshot.status = 'reconnecting';
        this.snapshot.pipeIndex = -1;
        this.snapshot.errorMessage = 'Discord closed or restarted. Waiting to reconnect...';
        this.emitChange();
        this.scheduleReconnect();
      }
    });

    this.ipc.on('activityResponse', (info: { sent: SanitizedActivityPayload | null; response: unknown }) => {
      const record = info.response && typeof info.response === 'object' ? (info.response as Record<string, unknown>) : null;
      const replyAssets =
        record?.assets && typeof record.assets === 'object' ? (record.assets as Record<string, unknown>) : null;
      const sentLarge = info.sent?.assets?.large_image;
      const replyLarge = typeof replyAssets?.large_image === 'string' ? replyAssets.large_image : undefined;
      if (sentLarge && !replyLarge) {
        this.log('warn', `SET_ACTIVITY reply dropped assets.large_image (${sentLarge}); Discord rejected or did not proxy it.`);
      } else if (replyLarge) {
        this.log('info', `SET_ACTIVITY reply assets.large_image: ${replyLarge}`);
      }
    });
  }

  public getSnapshot(): SessionSnapshot {
    return { ...this.snapshot };
  }

  public getLogs(): DiagnosticEvent[] {
    return [...this.logs];
  }

  public getIpcTrace(): IpcTraceEntry[] {
    return this.ipc.getTrace();
  }

  public setBoundPid(pid: number | null): void {
    this.boundPid = pid && Number.isInteger(pid) && pid > 0 ? pid : null;
  }

  public setNativeBridge(bridge: NativeBridgeTransport | null): void {
    this.nativeBridge = bridge;
  }

  public getBoundPid(): number | null {
    return this.boundPid;
  }

  public async clearActivity(): Promise<void> {
    await this.turnOff();
  }

  public handleSystemResume(): void {
    if (!this.activeGame || this.snapshot.status === 'paused') return;
    this.lastSentDigest = null;
    const gen = this.sessionGen;
    this.log('info', 'Windows resumed from sleep. Refreshing Discord IPC connection...');
    this.enqueue(() => this.ipc.disconnect()).finally(() => {
      if (!this.activeGame || gen !== this.sessionGen || this.snapshot.status === 'paused') return;
      this.snapshot.status = 'reconnecting';
      this.emitChange();
      this.scheduleReconnect(1000);
    });
  }

  public async turnOn(opts: TurnOnOptions): Promise<SessionSnapshot> {
    const game = this.store.getById(opts.gameId);
    if (!game) throw new Error(`Game "${opts.gameId}" not found.`);

    if (!game.clientId || !/^\d{17,20}$/.test(game.clientId)) {
      this.snapshot.status = 'error';
      this.snapshot.errorCode = 'MISSING_CLIENT_ID';
      this.snapshot.errorMessage = `"${game.name}" does not have a Discord Application ID yet. Click "Edit / Set App ID" or Refresh Catalog.`;
      this.emitChange();
      throw new DiscordIpcError('MISSING_CLIENT_ID', this.snapshot.errorMessage);
    }

    this.clearTimers();
    const gen = ++this.sessionGen;
    const preset = game.presets.find((p) => p.id === opts.presetId) ?? game.presets[0];
    const isSameGame =
      this.activeGame?.id === game.id &&
      this.activeGame.clientId === game.clientId &&
      this.snapshot.status === 'active';

    const timerMode: TimerMode = opts.timerMode ?? 'elapsed';
    const offsetMinutes = Math.max(0, Math.min(1440, Math.floor(opts.offsetMinutes ?? 0)));
    const countdownMinutes = Math.max(1, Math.min(1440, Math.floor(opts.countdownMinutes ?? 25)));

    const { startTimestamp, endTimestamp } = computeSessionTimestamps({
      mode: timerMode,
      offsetMinutes,
      countdownMinutes,
      existingStartTimestamp: this.snapshot.startTimestamp,
      preserveElapsedStart: isSameGame,
      nowMs: this.nowFn(),
    });

    this.activeGame = game;
    this.snapshot = {
      ...this.snapshot,
      status: 'connecting',
      pauseReason: 'none',
      activeGameId: game.id,
      activeGameName: game.name,
      activePresetId: preset?.id ?? null,
      activityType: opts.activityType ?? preset?.activityType ?? game.defaultActivityType ?? 0,
      statusDisplayType:
        opts.statusDisplayType ?? preset?.statusDisplayType ?? game.defaultStatusDisplayType ?? 0,
      details: opts.details ?? preset?.details ?? '',
      detailsUrl: opts.detailsUrl ?? preset?.detailsUrl,
      state: opts.state ?? preset?.state ?? '',
      stateUrl: opts.stateUrl ?? preset?.stateUrl,
      largeImage: opts.largeImage,
      largeUrl: opts.largeUrl ?? preset?.largeUrl ?? game.largeUrl,
      smallImage: opts.smallImage !== undefined ? opts.smallImage : (preset?.smallImage ?? game.smallImage),
      smallText: opts.smallText ?? preset?.smallText ?? game.smallText,
      smallUrl: opts.smallUrl ?? preset?.smallUrl ?? game.smallUrl,
      partySize: opts.partySize ?? preset?.partySize,
      buttons: opts.buttons ?? game.buttons,
      timerMode,
      offsetMinutes,
      countdownMinutes,
      startTimestamp,
      endTimestamp,
      rateLimitUntil: null,
      autoRotate: opts.autoRotate ?? false,
      autoRotateMinutes: Math.max(1, Math.min(180, Math.floor(opts.autoRotateMinutes ?? 3))),
      stepIndex: preset ? game.presets.indexOf(preset) + 1 : 1,
      totalSteps: Math.max(1, game.presets.length),
      conflictProcessName: undefined,
      errorCode: undefined,
      errorMessage: undefined,
    };

    this.store.updateSettings({ lastActiveGameId: game.id });
    this.log('info', `Starting presence for ${game.name} (App ID ${game.clientId})`);
    this.emitChange();

    this.syncTimers();
    await this.enqueue(() => this.pushNow(gen));
    return this.getSnapshot();
  }

  public async updateActivity(opts: UpdateActivityOptions): Promise<SessionSnapshot> {
    if (!this.activeGame) {
      throw new Error('Turn on presence first before updating live activity.');
    }

    const fresh = this.store.getById(this.activeGame.id);
    if (fresh) this.activeGame = fresh;

    const timerMode = opts.timerMode ?? this.snapshot.timerMode;
    const offsetMinutes = Math.max(0, Math.min(1440, Math.floor(opts.offsetMinutes ?? this.snapshot.offsetMinutes)));
    const countdownMinutes = Math.max(1, Math.min(1440, Math.floor(opts.countdownMinutes ?? this.snapshot.countdownMinutes)));

    const { startTimestamp, endTimestamp } = computeSessionTimestamps({
      mode: timerMode,
      offsetMinutes,
      countdownMinutes,
      existingStartTimestamp: this.snapshot.startTimestamp,
      preserveElapsedStart: timerMode === 'elapsed',
      nowMs: this.nowFn(),
    });

    const nextPresetId =
      opts.presetId !== undefined ? opts.presetId : this.snapshot.activePresetId;
    const presetIdx = nextPresetId
      ? this.activeGame.presets.findIndex((p) => p.id === nextPresetId)
      : -1;

    this.snapshot = {
      ...this.snapshot,
      activePresetId: nextPresetId,
      activityType: opts.activityType ?? this.snapshot.activityType,
      statusDisplayType: opts.statusDisplayType ?? this.snapshot.statusDisplayType,
      details: opts.details,
      detailsUrl: opts.detailsUrl ?? this.snapshot.detailsUrl,
      state: opts.state,
      stateUrl: opts.stateUrl ?? this.snapshot.stateUrl,
      largeImage: opts.largeImage !== undefined ? opts.largeImage : this.snapshot.largeImage,
      largeUrl: opts.largeUrl ?? this.snapshot.largeUrl,
      smallImage: opts.smallImage !== undefined ? opts.smallImage : this.snapshot.smallImage,
      smallText: opts.smallText !== undefined ? opts.smallText : this.snapshot.smallText,
      smallUrl: opts.smallUrl !== undefined ? opts.smallUrl : this.snapshot.smallUrl,
      partySize: opts.partySize,
      buttons: opts.buttons ?? this.snapshot.buttons,
      timerMode,
      offsetMinutes,
      countdownMinutes,
      startTimestamp,
      endTimestamp,
      autoRotate: opts.autoRotate ?? this.snapshot.autoRotate,
      autoRotateMinutes: Math.max(1, Math.min(180, Math.floor(opts.autoRotateMinutes ?? this.snapshot.autoRotateMinutes))),
      stepIndex: presetIdx >= 0 ? presetIdx + 1 : this.snapshot.stepIndex,
      totalSteps: Math.max(1, this.activeGame.presets.length),
    };

    this.syncTimers();
    if (this.snapshot.status === 'paused') {
      this.emitChange();
      return this.getSnapshot();
    }

    await this.scheduleCoalescedPush();
    return this.getSnapshot();
  }

  public async toggleAfk(): Promise<SessionSnapshot> {
    if (!this.activeGame) return this.getSnapshot();
    if (this.snapshot.status === 'paused') {
      return this.resume();
    }
    await this.pauseSession('manual_afk');
    return this.getSnapshot();
  }

  public async resume(): Promise<SessionSnapshot> {
    if (!this.activeGame || this.snapshot.status !== 'paused') {
      return this.getSnapshot();
    }

    const resetTimer =
      this.snapshot.pauseReason === 'quiet_hours' && this.snapshot.timerMode === 'elapsed';
    if (resetTimer) {
      this.snapshot.startTimestamp = Math.floor(this.nowFn() / 1000);
    }

    this.snapshot.pauseReason = 'none';
    this.snapshot.conflictProcessName = undefined;
    this.snapshot.status = 'connecting';
    this.log('info', `Resuming presence for ${this.activeGame.name}.`);
    this.emitChange();
    this.syncTimers();

    const gen = this.sessionGen;
    await this.enqueue(() => this.pushNow(gen));
    return this.getSnapshot();
  }

  public async evaluateAutomation(now = new Date(), systemIdleSeconds = 0): Promise<void> {
    if (!this.activeGame) return;
    const settings = this.store.getSettings();

    // 1. Quiet Hours priority
    if (settings.quietHours.enabled) {
      const inQuiet = isWithinQuietHours(now, settings.quietHours.startHHMM, settings.quietHours.endHHMM);
      if (inQuiet && this.snapshot.status === 'active') {
        await this.pauseSession('quiet_hours');
        return;
      }
      if (!inQuiet && this.snapshot.status === 'paused' && this.snapshot.pauseReason === 'quiet_hours') {
        await this.resume();
        return;
      }
    } else if (this.snapshot.status === 'paused' && this.snapshot.pauseReason === 'quiet_hours') {
      await this.resume();
      return;
    }

    // 2. Windows Idle / AFK policy
    if (settings.idleAfk.enabled) {
      const isIdle = shouldTriggerIdleAfk(systemIdleSeconds, settings.idleAfk);
      if (isIdle && this.snapshot.status === 'active') {
        await this.pauseSession('system_idle');
        return;
      }
      if (!isIdle && this.snapshot.status === 'paused' && this.snapshot.pauseReason === 'system_idle') {
        await this.resume();
        return;
      }
    } else if (this.snapshot.status === 'paused' && this.snapshot.pauseReason === 'system_idle') {
      await this.resume();
      return;
    }

    // 3. Opt-in real-game conflict pause
    await this.checkConflictWatcher();
  }

  public async reconnectPreferredPipe(): Promise<void> {
    if (!this.activeGame || this.snapshot.status === 'paused') return;
    this.lastSentDigest = null;
    const gen = this.sessionGen;
    await this.enqueue(async () => {
      await this.ipc.disconnect();
      await this.pushNow(gen);
    });
  }

  public async turnOff(): Promise<SessionSnapshot> {
    this.clearTimers();
    this.sessionGen++;
    this.lastSentDigest = null;
    const prevName = this.activeGame?.name;
    this.activeGame = null;

    if (prevName) {
      this.log('info', `Cleared Discord presence for ${prevName}.`);
    }

    this.snapshot = {
      status: 'idle',
      pauseReason: 'none',
      activeGameId: null,
      activeGameName: null,
      activePresetId: null,
      discordUser: this.snapshot.discordUser,
      pipeIndex: -1,
      lastAckMs: null,
      activityType: 0,
      statusDisplayType: 0,
      details: '',
      state: '',
      largeImage: undefined,
      partySize: undefined,
      buttons: undefined,
      timerMode: 'elapsed',
      offsetMinutes: 0,
      countdownMinutes: this.snapshot.countdownMinutes,
      startTimestamp: null,
      endTimestamp: null,
      rateLimitUntil: null,
      autoRotate: false,
      autoRotateMinutes: this.snapshot.autoRotateMinutes,
    };

    this.emitChange();

    await this.enqueue(async () => {
      try {
        await this.nativeBridge?.clear();
      } catch {
        // Ignore bridge clear errors during shutdown
      }
      try {
        if (this.ipc.connected) {
          await this.ipc.setActivity(null, { pid: this.boundPid ?? undefined });
        }
      } catch {
        // Ignore if Discord already closed
      }
      await this.ipc.disconnect();
    });

    return this.getSnapshot();
  }

  private async pauseSession(reason: PauseReason, conflictProcess?: string): Promise<void> {
    if (!this.activeGame) return;
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.rotateTimer) {
      clearTimeout(this.rotateTimer);
      this.rotateTimer = null;
    }

    this.snapshot.status = 'paused';
    this.snapshot.pauseReason = reason;
    this.snapshot.rateLimitUntil = null;
    this.snapshot.conflictProcessName = conflictProcess;
    this.lastSentDigest = null;
    this.log('info', `Paused presence (${reason}${conflictProcess ? `: ${conflictProcess}` : ''}).`);
    this.emitChange();

    const settings = this.store.getSettings();
    const game = this.activeGame;
    const gen = this.sessionGen;

    await this.enqueue(async () => {
      if (!this.activeGame || gen !== this.sessionGen) return;
      try {
        if (this.nativeBridge?.isConnected()) {
          if (reason === 'system_idle' && settings.idleAfk.behavior === 'afk_status') {
            const afkPayload = buildPresencePayload(game, this.snapshot, settings, new Date(this.nowFn()));
            await this.nativeBridge.publish(game, afkPayload, this.snapshot);
          } else {
            await this.nativeBridge.clear();
          }
          return;
        }
        if (reason === 'system_idle' && settings.idleAfk.behavior === 'afk_status') {
          if (!this.ipc.connected) {
            await this.ipc.connect(game.clientId, settings.preferredPipeIndex);
          }
          await this.ipc.setActivity(
            buildPresencePayload(game, this.snapshot, settings, new Date(this.nowFn()))
          );
          this.lastPushAt = this.nowFn();
        } else if (this.ipc.connected) {
          await this.ipc.setActivity(null);
        }
      } catch {
        // Ignore transient errors while pausing
      }
    });
  }

  private async checkConflictWatcher(): Promise<void> {
    if (!this.activeGame) return;
    const settings = this.store.getSettings();
    if (!settings.conflictPause.enabled) {
      if (this.snapshot.status === 'paused' && this.snapshot.pauseReason === 'real_game_conflict') {
        await this.resume();
      }
      return;
    }

    if (
      this.snapshot.status !== 'active' &&
      !(this.snapshot.status === 'paused' && this.snapshot.pauseReason === 'real_game_conflict')
    ) {
      return;
    }

    const match = await this.conflictWatcher.findRunningConflict(settings.conflictPause);
    if (match && this.snapshot.status === 'active') {
      await this.pauseSession('real_game_conflict', match);
    } else if (
      !match &&
      this.snapshot.status === 'paused' &&
      this.snapshot.pauseReason === 'real_game_conflict'
    ) {
      await this.resume();
    }
  }

  private async scheduleCoalescedPush(): Promise<void> {
    const gen = this.sessionGen;
    if (this.nativeBridge?.isConnected()) {
      this.snapshot.rateLimitUntil = null;
      this.emitChange();
      await this.enqueue(() => this.pushNow(gen));
      return;
    }
    const elapsed = this.nowFn() - this.lastPushAt;
    if (elapsed >= MIN_UPDATE_INTERVAL_MS) {
      this.snapshot.rateLimitUntil = null;
      this.emitChange();
      await this.enqueue(() => this.pushNow(gen));
      return;
    }

    const waitMs = MIN_UPDATE_INTERVAL_MS - elapsed;
    this.snapshot.rateLimitUntil = this.nowFn() + waitMs;
    this.log('info', `Coalescing update for ${Math.ceil(waitMs / 1000)}s to respect Discord rate limit.`);
    this.emitChange();

    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.snapshot.rateLimitUntil = null;
      this.enqueue(() => this.pushNow(gen)).catch(() => {});
    }, waitMs);
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.opQueue.then(task, task);
    this.opQueue = run.catch(() => {});
    return run;
  }

  private isPausedOrStale(gen: number): boolean {
    return !this.activeGame || gen !== this.sessionGen || this.snapshot.status === 'paused';
  }

  private async pushNow(gen: number): Promise<void> {
    const game = this.activeGame;
    if (!game || this.isPausedOrStale(gen)) return;

    const computePayloadDigest = (
      transport: 'bridge' | 'ipc',
      clientId: string,
      pid: number | null,
      payload: SanitizedActivityPayload
    ): string =>
      crypto
        .createHash('sha256')
        .update(JSON.stringify({ transport, clientId, pid, payload }))
        .digest('hex');

    const settings = this.store.getSettings();
    try {
      if (this.nativeBridge?.isConnected()) {
        const payload = buildPresencePayload(game, this.snapshot, settings, new Date(this.nowFn()));
        const digest = computePayloadDigest('bridge', game.clientId, this.boundPid, payload);
        if (digest === this.lastSentDigest && this.snapshot.status === 'active') {
          this.snapshot.rateLimitUntil = null;
          return;
        }
        if (this.ipc.connected) {
          await this.ipc.setActivity(null, { pid: this.boundPid ?? undefined }).catch(() => {});
          await this.ipc.disconnect().catch(() => {});
        }
        const t0 = this.nowFn();
        await this.nativeBridge.publish(game, payload, this.snapshot);
        if (this.isPausedOrStale(gen)) return;
        this.lastSentDigest = digest;
        const ackMs = Math.max(1, this.nowFn() - t0);
        this.lastPushAt = this.nowFn();
        this.reconnectAttempt = 0;
        this.snapshot.status = 'active';
        this.snapshot.lastAckMs = ackMs;
        this.snapshot.rateLimitUntil = null;
        this.snapshot.errorCode = undefined;
        this.snapshot.errorMessage = undefined;
        this.log('info', `Engine B Console Bridge SET_STATE (${ackMs}ms)`, {
          gameId: game.id,
          clientId: game.clientId,
          details: payload.details,
          state: payload.state,
        });
        this.emitChange();
        return;
      }

      const info = await this.ipc.connect(game.clientId, settings.preferredPipeIndex);
      if (this.isPausedOrStale(gen)) return;

      if (info.username) this.snapshot.discordUser = info.username;
      this.snapshot.pipeIndex = info.pipeIndex;

      const payload = buildPresencePayload(
        game,
        this.snapshot,
        settings,
        new Date(this.nowFn())
      );
      const digest = computePayloadDigest('ipc', game.clientId, this.boundPid, payload);
      if (digest === this.lastSentDigest && this.snapshot.status === 'active') {
        this.snapshot.rateLimitUntil = null;
        return;
      }

      const ackMs = await this.ipc.setActivity(payload, { pid: this.boundPid ?? undefined });
      if (this.isPausedOrStale(gen)) return;
      this.lastSentDigest = digest;

      this.lastPushAt = this.nowFn();
      this.reconnectAttempt = 0;

      this.snapshot.status = 'active';
      this.snapshot.lastAckMs = ackMs;
      this.snapshot.rateLimitUntil = null;
      this.snapshot.errorCode = undefined;
      this.snapshot.errorMessage = undefined;

              this.log('info', `SET_ACTIVITY ACK (${ackMs}ms) on discord-ipc-${info.pipeIndex}`, {
          gameId: game.id,
          clientId: game.clientId,
          pipeIndex: info.pipeIndex,
          ackMs,
          discordUser: info.username,
          details: payload.details,
          state: payload.state,
          statusDisplayType: payload.status_display_type,
          largeImage: payload.assets?.large_image,
          smallImage: payload.assets?.small_image,
        });
      this.emitChange();
    } catch (err) {
      if (this.isPausedOrStale(gen)) return;
      this.lastSentDigest = null;

      const ipcErr = err instanceof DiscordIpcError ? err : null;
      this.snapshot.errorCode = ipcErr?.code ?? 'UNKNOWN';
      this.snapshot.errorMessage = err instanceof Error ? err.message : 'Failed to update Discord.';
      this.log('error', `[${this.snapshot.errorCode}] ${this.snapshot.errorMessage}`, {
        gameId: game.id,
        clientId: game.clientId,
      });

      if (
        ipcErr?.code === 'ADMIN_PERMISSION_MISMATCH' ||
        ipcErr?.code === 'INVALID_CLIENT_ID' ||
        ipcErr?.code === 'MISSING_CLIENT_ID' ||
        ipcErr?.code === 'RPC_REJECTED'
      ) {
        this.snapshot.status = 'error';
      } else {
        this.snapshot.status = 'reconnecting';
        this.scheduleReconnect();
      }
      this.emitChange();
    }
  }

  private syncTimers(): void {
    this.syncScenarioTimer();
    this.syncDynamicTimeTimer();
    this.syncConflictTimer();
  }

  private syncScenarioTimer(): void {
    if (this.rotateTimer) {
      clearTimeout(this.rotateTimer);
      this.rotateTimer = null;
    }

    if (!this.activeGame || !this.snapshot.autoRotate || this.snapshot.status === 'paused') {
      return;
    }

    const step = getNextScenarioStep(
      this.activeGame,
      this.snapshot.activePresetId,
      this.snapshot.autoRotateMinutes
    );
    if (!step) return;

    this.rotateTimer = setTimeout(() => {
      this.rotateTimer = null;
      if (!this.activeGame || !this.snapshot.autoRotate || this.snapshot.status === 'paused') return;
      const fresh = this.store.getById(this.activeGame.id);
      if (!fresh || fresh.presets.length < 2) return;
      this.activeGame = fresh;

      this.log('info', `Scenario step ${step.stepIndex}/${step.totalSteps} -> "${step.preset.label}"`);
      this.updateActivity({
        presetId: step.preset.id,
        activityType: step.preset.activityType ?? fresh.defaultActivityType,
        statusDisplayType: step.preset.statusDisplayType ?? fresh.defaultStatusDisplayType,
        details: step.preset.details,
        detailsUrl: step.preset.detailsUrl,
        state: step.preset.state,
        stateUrl: step.preset.stateUrl,
        largeUrl: step.preset.largeUrl ?? fresh.largeUrl,
        smallImage: step.preset.smallImage ?? fresh.smallImage,
        smallText: step.preset.smallText ?? fresh.smallText,
        smallUrl: step.preset.smallUrl ?? fresh.smallUrl,
        partySize: step.preset.partySize,
      }).catch(() => {});
    }, step.delayMs);
    this.rotateTimer.unref();
  }

  private syncDynamicTimeTimer(): void {
    if (this.timeRefreshTimer) {
      clearInterval(this.timeRefreshTimer);
      this.timeRefreshTimer = null;
    }

    if (!this.activeGame || this.snapshot.status === 'paused') return;
    if (
      !usesDynamicTimeToken(this.snapshot.details) &&
      !usesDynamicTimeToken(this.snapshot.state)
    ) {
      return;
    }

    this.timeRefreshTimer = setInterval(() => {
      if (!this.activeGame || this.snapshot.status !== 'active') return;
      this.scheduleCoalescedPush().catch(() => {});
    }, DYNAMIC_TIME_REFRESH_MS);
    this.timeRefreshTimer.unref();
  }

  private syncConflictTimer(): void {
    if (this.conflictTimer) {
      clearInterval(this.conflictTimer);
      this.conflictTimer = null;
    }
    const settings = this.store.getSettings();
    if (!this.activeGame || !settings.conflictPause.enabled || settings.conflictPause.watchedProcesses.length === 0) {
      return;
    }

    this.conflictTimer = setInterval(() => {
      this.checkConflictWatcher().catch(() => {});
    }, 15_000);
    this.conflictTimer.unref();
  }

  private scheduleReconnect(overrideMs?: number): void {
    if (this.reconnectTimer || !this.activeGame) return;
    const gen = this.sessionGen;
    const delay = overrideMs ?? Math.min(3000 * 2 ** this.reconnectAttempt, 20_000);
    this.reconnectAttempt++;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.activeGame && gen === this.sessionGen && this.snapshot.status !== 'paused') {
        this.enqueue(() => this.pushNow(gen)).catch(() => {});
      }
    }, delay);
  }

  private clearTimers(): void {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.rotateTimer) clearTimeout(this.rotateTimer);
    if (this.timeRefreshTimer) clearInterval(this.timeRefreshTimer);
    if (this.conflictTimer) clearInterval(this.conflictTimer);
    this.flushTimer = null;
    this.reconnectTimer = null;
    this.rotateTimer = null;
    this.timeRefreshTimer = null;
    this.conflictTimer = null;
  }

  private log(level: DiagnosticEvent['level'], message: string, meta?: Record<string, unknown>): void {
    this.logs.unshift({ at: this.nowFn(), level, message });
    if (this.logs.length > MAX_DIAGNOSTIC_LOGS) {
      this.logs.length = MAX_DIAGNOSTIC_LOGS;
    }
    this.logger?.log(level, 'presence', message, meta);
  }

  private emitChange(): void {
    this.emit('change', this.getSnapshot());
  }
}
