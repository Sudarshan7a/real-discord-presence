import {
  computeWireActivityHash,
  sanitizeWireAssets,
  type DiscordWireActivity,
} from './activity-asset-sanitizer';
import type { ActivePidSource } from './priority-registry-types';

export interface ActivePidContext {
  pid: number;
  source: ActivePidSource;
}

export interface IpcDispatchTransport {
  isConnected(): boolean;
  setActivity(pid: number, activity: DiscordWireActivity): Promise<IpcSetActivityAck>;
  clearActivity(pid: number): Promise<void>;
}

export interface IpcSetActivityAck {
  ok: boolean;
  evt?: string;
  errorCode?: number;
  errorMessage?: string;
  returnedAssets?: Record<string, unknown> | null;
}

export interface EngineBDispatchTransport {
  isConnected(): boolean;
  getSyntheticPid(appId: string): number | null;
  dispatchLocalActivityUpdate(
    pid: number,
    activity: DiscordWireActivity,
  ): Promise<void>;
  clearLocalActivity(pid: number): Promise<void>;
}

export interface EngineAPidProvider {
  getActiveStubPid(appId: string): number | null;
}

export interface CoordinatorDispatchResult {
  dispatched: boolean;
  skippedReason?: 'unchanged_hash' | 'no_transport';
  transportUsed: 'ipc' | 'engine-b' | 'none';
  pidSource: ActivePidSource;
  pid: number;
  ipcAck?: IpcSetActivityAck;
}

export interface SessionDispatchCoordinatorOptions {
  ipc: IpcDispatchTransport;
  engineB: EngineBDispatchTransport;
  engineA: EngineAPidProvider;
  electronPid?: number;
  onDiagnostics?: (entry: {
    level: 'info' | 'warn';
    message: string;
    meta?: Record<string, unknown>;
  }) => void;
}

/**
 * Unifies PID selection, live-asset sanitization, and hash-gated dispatching
 * across HardenedDiscordIpc, Engine B, and Engine A.
 *
 * Critical invariant: When HardenedDiscordIpc is connected, IPC owns Rich Presence
 * (`SET_ACTIVITY`) bound to the unified PID while Engine B owns `RunningGameStore`
 * + priority hooks—preventing Engine B from overwriting valid IPC `assets` with
 * raw or empty `LOCAL_ACTIVITY_UPDATE` payloads.
 */
export class SessionDispatchCoordinator {
  private readonly electronPid: number;
  private lastHash: string | null = null;
  private lastTransport: 'ipc' | 'engine-b' | null = null;
  private lastPidContext: ActivePidContext | null = null;

  constructor(private readonly options: SessionDispatchCoordinatorOptions) {
    this.electronPid = options.electronPid ?? process.pid;
  }

  getActivePidContext(): ActivePidContext | null {
    return this.lastPidContext;
  }

  /**
   * Resolves the single authoritative PID for a game session:
   * Engine B synthetic PID > Engine A stub PID > Electron process PID.
   */
  resolveActivePid(appId: string): ActivePidContext {
    if (this.options.engineB.isConnected()) {
      const syntheticPid = this.options.engineB.getSyntheticPid(appId);
      if (syntheticPid !== null) {
        return { pid: syntheticPid, source: 'engine-b' };
      }
    }

    const stubPid = this.options.engineA.getActiveStubPid(appId);
    if (stubPid !== null) {
      return { pid: stubPid, source: 'engine-a' };
    }

    return { pid: this.electronPid, source: 'electron' };
  }

  /**
   * Sanitizes and dispatches an activity payload using hash-gating so unchanged
   * ticks (or 30s lastFocused keepalives) never emit redundant wire traffic.
   */
  async dispatchActivity(
    rawActivity: DiscordWireActivity,
    options: { allowUploadedAssetKeys?: boolean; force?: boolean } = {},
  ): Promise<CoordinatorDispatchResult> {
    const pidCtx = this.resolveActivePid(rawActivity.application_id);
    const sanitizedAssets = sanitizeWireAssets(rawActivity.assets, {
      allowUploadedAssetKeys: options.allowUploadedAssetKeys,
    });

    const wireActivity: DiscordWireActivity = {
      ...rawActivity,
    };
    if (sanitizedAssets) {
      wireActivity.assets = sanitizedAssets;
    } else {
      delete wireActivity.assets;
    }

    const transport: 'ipc' | 'engine-b' | 'none' = this.options.ipc.isConnected()
      ? 'ipc'
      : this.options.engineB.isConnected()
        ? 'engine-b'
        : 'none';

    if (transport === 'none') {
      return {
        dispatched: false,
        skippedReason: 'no_transport',
        transportUsed: 'none',
        pidSource: pidCtx.source,
        pid: pidCtx.pid,
      };
    }

    const nextHash = computeWireActivityHash(pidCtx.pid, wireActivity);
    if (
      !options.force &&
      nextHash === this.lastHash &&
      transport === this.lastTransport
    ) {
      return {
        dispatched: false,
        skippedReason: 'unchanged_hash',
        transportUsed: transport,
        pidSource: pidCtx.source,
        pid: pidCtx.pid,
      };
    }

    // If PID or transport switched mid-session, clear the old slot cleanly first
    if (
      this.lastPidContext &&
      this.lastTransport &&
      (this.lastPidContext.pid !== pidCtx.pid || this.lastTransport !== transport)
    ) {
      await this.clearPreviousSlot(this.lastTransport, this.lastPidContext.pid);
    }

    if (transport === 'ipc') {
      const ack = await this.options.ipc.setActivity(pidCtx.pid, wireActivity);
      this.logIpcAck(pidCtx, wireActivity.application_id, ack);
      if (ack.ok) {
        this.lastHash = nextHash;
        this.lastTransport = 'ipc';
        this.lastPidContext = pidCtx;
      }
      return {
        dispatched: ack.ok,
        transportUsed: 'ipc',
        pidSource: pidCtx.source,
        pid: pidCtx.pid,
        ipcAck: ack,
      };
    }

    // Fallback when Discord IPC pipe is unavailable: dispatch via Engine B
    // (the Engine B bridge runs EngineBAssetTokenResolver before LOCAL_ACTIVITY_UPDATE).
    await this.options.engineB.dispatchLocalActivityUpdate(pidCtx.pid, wireActivity);
    this.lastHash = nextHash;
    this.lastTransport = 'engine-b';
    this.lastPidContext = pidCtx;

    return {
      dispatched: true,
      transportUsed: 'engine-b',
      pidSource: pidCtx.source,
      pid: pidCtx.pid,
    };
  }

  async clearActiveSession(): Promise<void> {
    if (this.lastTransport && this.lastPidContext) {
      await this.clearPreviousSlot(this.lastTransport, this.lastPidContext.pid);
    }
    this.lastHash = null;
    this.lastTransport = null;
    this.lastPidContext = null;
  }

  invalidateHash(): void {
    this.lastHash = null;
  }

  private async clearPreviousSlot(
    transport: 'ipc' | 'engine-b',
    pid: number,
  ): Promise<void> {
    try {
      if (transport === 'ipc' && this.options.ipc.isConnected()) {
        await this.options.ipc.clearActivity(pid);
      } else if (transport === 'engine-b' && this.options.engineB.isConnected()) {
        await this.options.engineB.clearLocalActivity(pid);
      }
    } catch {
      // Best-effort cleanup on disconnect or PID handoff
    }
  }

  private logIpcAck(
    pidCtx: ActivePidContext,
    appId: string,
    ack: IpcSetActivityAck,
  ): void {
    if (!ack.ok || ack.evt === 'ERROR') {
      this.options.onDiagnostics?.({
        level: 'warn',
        message: 'Discord IPC SET_ACTIVITY returned ERROR frame',
        meta: {
          appId,
          pid: pidCtx.pid,
          pidSource: pidCtx.source,
          errorCode: ack.errorCode,
          errorMessage: ack.errorMessage,
        },
      });
      return;
    }

    this.options.onDiagnostics?.({
      level: 'info',
      message: 'Discord IPC SET_ACTIVITY acknowledged',
      meta: {
        appId,
        pid: pidCtx.pid,
        pidSource: pidCtx.source,
        returnedAssets: ack.returnedAssets ?? null,
      },
    });
  }
}
