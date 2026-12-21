export interface ManagedStubProcess {
  readonly appId: string;
  readonly pid: number;
  readonly startedAtMs: number;
  readonly verified: boolean;
  terminate: () => Promise<void> | void;
}

export interface StubDwellGuardOptions {
  /** Minimum ms a verified stub stays alive so discord_utils (~5s poll) records it. */
  minDwellMs: number;
  /** Cap on simultaneous lingering stubs during rapid game switching. */
  maxLingeringStubs?: number;
  nowMs?: () => number;
}

interface LingeringEntry {
  stub: ManagedStubProcess;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Coordinates graceful Engine A stub shutdowns so rapid game switching does not
 * cancel native Discord process detection, while still supporting instant kills
 * when StubSafetyPolicy detects kernel anti-cheat or the app exits.
 */
export class StubDwellGuard {
  private minDwellMs: number;
  private readonly maxLingeringStubs: number;
  private readonly nowMs: () => number;
  private readonly lingering = new Map<number, LingeringEntry>();

  constructor(options: StubDwellGuardOptions) {
    this.minDwellMs = options.minDwellMs;
    this.maxLingeringStubs = options.maxLingeringStubs ?? 2;
    this.nowMs = options.nowMs ?? (() => Date.now());
  }

  setMinDwellMs(minDwellMs: number): void {
    this.minDwellMs = minDwellMs;
  }

  get lingeringCount(): number {
    return this.lingering.size;
  }

  /**
   * Releases a stub process. If `allowDwell` is true and the stub is verified
   * with remaining dwell time, delays termination so Discord's process scanner
   * catches it. Otherwise terminates immediately.
   */
  async releaseStub(
    stub: ManagedStubProcess,
    options: { allowDwell: boolean },
  ): Promise<'terminated_now' | 'scheduled_dwell'> {
    if (!options.allowDwell || !stub.verified) {
      await this.terminateSingle(stub);
      return 'terminated_now';
    }

    const elapsed = Math.max(0, this.nowMs() - stub.startedAtMs);
    const remainingMs = this.minDwellMs - elapsed;

    if (remainingMs <= 0) {
      await this.terminateSingle(stub);
      return 'terminated_now';
    }

    // Enforce bounded lingering stubs by evicting the oldest lingering stub first
    while (this.lingering.size >= this.maxLingeringStubs) {
      const oldestPid = this.lingering.keys().next().value;
      if (oldestPid === undefined) break;
      await this.cancelAndTerminatePid(oldestPid);
    }

    const timer = setTimeout(() => {
      this.lingering.delete(stub.pid);
      void Promise.resolve(stub.terminate()).catch(() => {});
    }, remainingMs);

    // Do not block Node/Electron process shutdown on a dwell timer
    if (typeof timer.unref === 'function') {
      timer.unref();
    }

    this.lingering.set(stub.pid, { stub, timer });
    return 'scheduled_dwell';
  }

  /**
   * Immediately terminates all lingering stubs. Must be invoked on:
   * - StubSafetyPolicy anti-cheat detection (e.g., Vanguard vgc)
   * - Electron app quit / before-quit
   * - User Force Stop action
   */
  async terminateAllImmediately(): Promise<number> {
    const pids = Array.from(this.lingering.keys());
    for (const pid of pids) {
      await this.cancelAndTerminatePid(pid);
    }
    return pids.length;
  }

  private async cancelAndTerminatePid(pid: number): Promise<void> {
    const entry = this.lingering.get(pid);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.lingering.delete(pid);
    await this.terminateSingle(entry.stub);
  }

  private async terminateSingle(stub: ManagedStubProcess): Promise<void> {
    try {
      await stub.terminate();
    } catch {
      // Stub may already have exited via stdin EOF watcher
    }
  }
}
