import { EventEmitter } from 'node:events';
import { HardenedDiscordIpc } from '../discord/ipc-client';
import { sanitizeActivity } from '../discord/payload-sanitizer';
import { DiscordIpcError } from '../shared/errors';
import {
  DiagnosticEvent,
  SavedGame,
  SessionSnapshot,
  TimerMode,
  TurnOnOptions,
  UpdateActivityOptions,
} from '../shared/types';
import { LibraryStore } from '../games/library-store';

const MIN_UPDATE_INTERVAL_MS = 15_500;
const MAX_DIAGNOSTIC_LOGS = 30;

export class PresenceManager extends EventEmitter {
  private readonly ipc = new HardenedDiscordIpc();
  private activeGame: SavedGame | null = null;
  private lastPushAt = 0;
  private flushTimer: NodeJS.Timeout | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private rotateTimer: NodeJS.Timeout | null = null;
  private reconnectAttempt = 0;
  private sessionGen = 0;
  private opQueue: Promise<void> = Promise.resolve();
  private logs: DiagnosticEvent[] = [];

  private snapshot: SessionSnapshot = {
    status: 'idle',
    activeGameId: null,
    activeGameName: null,
    activePresetId: null,
    pipeIndex: -1,
    lastAckMs: null,
    details: '',
    state: '',
    timerMode: 'elapsed',
    offsetMinutes: 0,
    startTimestamp: null,
    rateLimitUntil: null,
    autoRotate: false,
    autoRotateMinutes: 3,
  };

  constructor(private readonly store: LibraryStore) {
    super();

    this.ipc.on('disconnected', () => {
      if (this.activeGame) {
        this.log('warn', 'Discord IPC pipe disconnected. Scheduling auto-reconnect...');
        this.snapshot.status = 'reconnecting';
        this.snapshot.pipeIndex = -1;
        this.snapshot.errorMessage = 'Discord closed or restarted. Waiting to reconnect...';
        this.emitChange();
        this.scheduleReconnect();
      }
    });
  }

  public getSnapshot(): SessionSnapshot {
    return { ...this.snapshot };
  }

  public getLogs(): DiagnosticEvent[] {
    return [...this.logs];
  }

  public handleSystemResume(): void {
    if (!this.activeGame) return;
    const gen = this.sessionGen;
    this.log('info', 'Windows resumed from sleep. Refreshing Discord IPC connection...');
    this.enqueue(() => this.ipc.disconnect()).finally(() => {
      if (!this.activeGame || gen !== this.sessionGen) return;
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

    let startTimestamp: number | null = null;
    if (timerMode === 'elapsed') {
      startTimestamp = isSameGame && this.snapshot.startTimestamp
        ? this.snapshot.startTimestamp
        : Math.floor(Date.now() / 1000);
    } else if (timerMode === 'offset') {
      startTimestamp = Math.floor(Date.now() / 1000) - offsetMinutes * 60;
    }

    this.activeGame = game;
    this.snapshot = {
      ...this.snapshot,
      status: 'connecting',
      activeGameId: game.id,
      activeGameName: game.name,
      activePresetId: preset?.id ?? null,
      details: opts.details ?? preset?.details ?? '',
      state: opts.state ?? preset?.state ?? '',
      partySize: opts.partySize ?? preset?.partySize,
      timerMode,
      offsetMinutes,
      startTimestamp,
      rateLimitUntil: null,
      autoRotate: opts.autoRotate ?? false,
      autoRotateMinutes: Math.max(1, Math.min(120, Math.floor(opts.autoRotateMinutes ?? 3))),
      errorCode: undefined,
      errorMessage: undefined,
    };

    this.log('info', `Starting presence for ${game.name} (App ID ${game.clientId})`);
    this.emitChange();

    this.syncAutoRotateTimer();
    await this.enqueue(() => this.pushNow(gen));
    return this.getSnapshot();
  }

  public async updateActivity(opts: UpdateActivityOptions): Promise<SessionSnapshot> {
    if (!this.activeGame) {
      throw new Error('Turn on presence first before updating live activity.');
    }

    // Refresh latest saved icon/metadata
    const fresh = this.store.getById(this.activeGame.id);
    if (fresh) this.activeGame = fresh;

    const timerMode = opts.timerMode ?? this.snapshot.timerMode;
    const offsetMinutes = Math.max(0, Math.min(1440, Math.floor(opts.offsetMinutes ?? this.snapshot.offsetMinutes)));

    let startTimestamp = this.snapshot.startTimestamp;
    if (timerMode === 'none') {
      startTimestamp = null;
    } else if (timerMode === 'offset') {
      startTimestamp = Math.floor(Date.now() / 1000) - offsetMinutes * 60;
    } else if (timerMode === 'elapsed' && !startTimestamp) {
      startTimestamp = Math.floor(Date.now() / 1000);
    }

    this.snapshot = {
      ...this.snapshot,
      activePresetId: opts.presetId !== undefined ? opts.presetId : this.snapshot.activePresetId,
      details: opts.details,
      state: opts.state,
      partySize: opts.partySize,
      timerMode,
      offsetMinutes,
      startTimestamp,
      autoRotate: opts.autoRotate ?? this.snapshot.autoRotate,
      autoRotateMinutes: Math.max(1, Math.min(120, Math.floor(opts.autoRotateMinutes ?? this.snapshot.autoRotateMinutes))),
    };

    this.syncAutoRotateTimer();
    const gen = this.sessionGen;

    const elapsed = Date.now() - this.lastPushAt;
    if (elapsed >= MIN_UPDATE_INTERVAL_MS) {
      this.snapshot.rateLimitUntil = null;
      this.emitChange();
      await this.enqueue(() => this.pushNow(gen));
    } else {
      const waitMs = MIN_UPDATE_INTERVAL_MS - elapsed;
      this.snapshot.rateLimitUntil = Date.now() + waitMs;
      this.log('info', `Coalescing update for ${Math.ceil(waitMs / 1000)}s to respect Discord rate limit.`);
      this.emitChange();

      if (this.flushTimer) clearTimeout(this.flushTimer);
      this.flushTimer = setTimeout(() => {
        this.flushTimer = null;
        this.snapshot.rateLimitUntil = null;
        this.enqueue(() => this.pushNow(gen)).catch(() => {});
      }, waitMs);
    }

    return this.getSnapshot();
  }

  public async turnOff(): Promise<SessionSnapshot> {
    this.clearTimers();
    this.sessionGen++;
    const prevName = this.activeGame?.name;
    this.activeGame = null;

    if (prevName) {
      this.log('info', `Cleared Discord presence for ${prevName}.`);
    }

    this.snapshot = {
      status: 'idle',
      activeGameId: null,
      activeGameName: null,
      activePresetId: null,
      discordUser: this.snapshot.discordUser,
      pipeIndex: -1,
      lastAckMs: null,
      details: '',
      state: '',
      partySize: undefined,
      timerMode: 'elapsed',
      offsetMinutes: 0,
      startTimestamp: null,
      rateLimitUntil: null,
      autoRotate: false,
      autoRotateMinutes: this.snapshot.autoRotateMinutes,
    };

    this.emitChange();

    await this.enqueue(async () => {
      try {
        if (this.ipc.connected) {
          await this.ipc.setActivity(null);
        }
      } catch {
        // Ignore if Discord already closed
      }
      await this.ipc.disconnect();
    });

    return this.getSnapshot();
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.opQueue.then(task, task);
    this.opQueue = run.catch(() => {});
    return run;
  }

  private async pushNow(gen: number): Promise<void> {
    const game = this.activeGame;
    if (!game || gen !== this.sessionGen) return;

    try {
      const info = await this.ipc.connect(game.clientId);
      if (!this.activeGame || gen !== this.sessionGen) return;

      if (info.username) this.snapshot.discordUser = info.username;
      this.snapshot.pipeIndex = info.pipeIndex;

      const payload = sanitizeActivity({
        type: 0,
        details: this.snapshot.details,
        state: this.snapshot.state,
        startTimestamp: this.snapshot.startTimestamp ?? undefined,
        largeImage: game.iconUrl ?? undefined,
        largeText: game.name,
        partySize: this.snapshot.partySize,
        buttons: game.buttons,
      });

      const ackMs = await this.ipc.setActivity(payload);
      if (!this.activeGame || gen !== this.sessionGen) return;

      this.lastPushAt = Date.now();
      this.reconnectAttempt = 0;

      this.snapshot.status = 'active';
      this.snapshot.lastAckMs = ackMs;
      this.snapshot.rateLimitUntil = null;
      this.snapshot.errorCode = undefined;
      this.snapshot.errorMessage = undefined;

      this.log('info', `SET_ACTIVITY ACK (${ackMs}ms) on discord-ipc-${info.pipeIndex}`);
      this.emitChange();
    } catch (err) {
      if (!this.activeGame || gen !== this.sessionGen) return;

      const ipcErr = err instanceof DiscordIpcError ? err : null;
      this.snapshot.errorCode = ipcErr?.code ?? 'UNKNOWN';
      this.snapshot.errorMessage = err instanceof Error ? err.message : 'Failed to update Discord.';
      this.log('error', `[${this.snapshot.errorCode}] ${this.snapshot.errorMessage}`);

      if (
        ipcErr?.code === 'ADMIN_PERMISSION_MISMATCH' ||
        ipcErr?.code === 'INVALID_CLIENT_ID' ||
        ipcErr?.code === 'MISSING_CLIENT_ID'
      ) {
        this.snapshot.status = 'error';
      } else {
        this.snapshot.status = 'reconnecting';
        this.scheduleReconnect();
      }
      this.emitChange();
    }
  }

  private syncAutoRotateTimer(): void {
    if (this.rotateTimer) {
      clearInterval(this.rotateTimer);
      this.rotateTimer = null;
    }

    if (!this.activeGame || !this.snapshot.autoRotate) return;
    if (this.activeGame.presets.length < 2) return;

    const intervalMs = Math.max(60_000, this.snapshot.autoRotateMinutes * 60_000);
    this.rotateTimer = setInterval(() => {
      if (!this.activeGame || !this.snapshot.autoRotate) return;
      const fresh = this.store.getById(this.activeGame.id);
      if (!fresh || fresh.presets.length < 2) return;
      this.activeGame = fresh;

      const curIdx = fresh.presets.findIndex((p) => p.id === this.snapshot.activePresetId);
      const next = fresh.presets[(curIdx + 1) % fresh.presets.length]!;
      this.log('info', `Auto-rotating preset -> "${next.label}"`);
      this.updateActivity({
        presetId: next.id,
        details: next.details,
        state: next.state,
        partySize: next.partySize,
      }).catch(() => {});
    }, intervalMs);
    this.rotateTimer.unref();
  }

  private scheduleReconnect(overrideMs?: number): void {
    if (this.reconnectTimer || !this.activeGame) return;
    const gen = this.sessionGen;
    const delay = overrideMs ?? Math.min(3000 * 2 ** this.reconnectAttempt, 20_000);
    this.reconnectAttempt++;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.activeGame && gen === this.sessionGen) {
        this.enqueue(() => this.pushNow(gen)).catch(() => {});
      }
    }, delay);
  }

  private clearTimers(): void {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.rotateTimer) clearInterval(this.rotateTimer);
    this.flushTimer = null;
    this.reconnectTimer = null;
    this.rotateTimer = null;
  }

  private log(level: DiagnosticEvent['level'], message: string): void {
    this.logs.unshift({ at: Date.now(), level, message });
    if (this.logs.length > MAX_DIAGNOSTIC_LOGS) {
      this.logs.length = MAX_DIAGNOSTIC_LOGS;
    }
  }

  private emitChange(): void {
    this.emit('change', this.getSnapshot());
  }
}
