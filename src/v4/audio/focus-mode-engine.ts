import {
  FocusModeConfigSchema,
  type FocusModeConfig,
  type FocusModeState,
  type FocusSignal,
  type FocusSignalKind,
} from './schemas';

export interface FocusTransition {
  changed: boolean;
  action: 'engage' | 'release' | 'none';
  state: FocusModeState;
}

/**
 * Hysteretic state machine for clutch (VALORANT C4 / CS2 C1) and hard boss (Genshin C4)
 * auto-ducking. Prevents flapping during quick peeks or mid-fight cutscene transitions.
 */
export class FocusModeEngine {
  private config: FocusModeConfig;
  private consecutiveClutchHits = 0;
  private bossRedSinceMs: number | null = null;
  private bossLastSeenMs: number | null = null;
  private holdReleaseAtMs: number | null = null;
  private state: FocusModeState = {
    active: false,
    kind: 'none',
    reason: null,
    packId: null,
    engagedAtMs: null,
    holdUntilMs: null,
  };

  constructor(config?: Partial<FocusModeConfig>) {
    this.config = FocusModeConfigSchema.parse(config ?? {});
  }

  public getConfig(): FocusModeConfig {
    return { ...this.config };
  }

  public updateConfig(patch: Partial<FocusModeConfig>): FocusModeConfig {
    this.config = FocusModeConfigSchema.parse({ ...this.config, ...patch });
    return this.getConfig();
  }

  public getState(): FocusModeState {
    return { ...this.state };
  }

  public reset(): FocusTransition {
    const wasActive = this.state.active;
    this.consecutiveClutchHits = 0;
    this.bossRedSinceMs = null;
    this.bossLastSeenMs = null;
    this.holdReleaseAtMs = null;
    this.state = {
      active: false,
      kind: 'none',
      reason: null,
      packId: null,
      engagedAtMs: null,
      holdUntilMs: null,
    };
    return { changed: wasActive, action: wasActive ? 'release' : 'none', state: this.getState() };
  }

  public ingest(signal: FocusSignal): FocusTransition {
    if (!this.config.enabled) {
      return this.reset();
    }

    if (!signal.focused) {
      return this.scheduleOrRelease(signal.tsMs, 'focus lost');
    }

    if (signal.kind === 'clutch') {
      const isClutch = signal.allyAlive === 1 && (signal.enemyAlive ?? 0) >= 2;
      if (isClutch) {
        this.consecutiveClutchHits += 1;
        this.holdReleaseAtMs = null;
        if (!this.state.active && this.consecutiveClutchHits >= 2) {
          return this.engage(
            'clutch',
            signal.packId,
            `1v${signal.enemyAlive ?? 2} clutch (${signal.source})`,
            signal.tsMs
          );
        }
        return { changed: false, action: 'none', state: this.getState() };
      }

      this.consecutiveClutchHits = 0;
      if (this.state.active && this.state.kind === 'clutch') {
        return this.scheduleOrRelease(signal.tsMs, 'clutch ended');
      }
      return { changed: false, action: 'none', state: this.getState() };
    }

    if (signal.kind === 'hard_boss') {
      const matched = this.matchesHardBoss(signal.bossName);
      if (signal.bossBarPresent && matched) {
        this.bossLastSeenMs = signal.tsMs;
        this.holdReleaseAtMs = null;
        const since = this.bossRedSinceMs ?? signal.tsMs;
        this.bossRedSinceMs = since;
        if (!this.state.active && signal.tsMs - since >= 2_000) {
          return this.engage('hard_boss', signal.packId, `Boss: ${matched}`, signal.tsMs);
        }
        return { changed: false, action: 'none', state: this.getState() };
      }

      this.bossRedSinceMs = null;
      if (this.state.active && this.state.kind === 'hard_boss') {
        const last = this.bossLastSeenMs ?? signal.tsMs;
        if (signal.tsMs - last >= this.config.bossReleaseMs) {
          this.bossLastSeenMs = null;
          return this.releaseNow();
        }
        this.state.holdUntilMs = last + this.config.bossReleaseMs;
      }
      return { changed: false, action: 'none', state: this.getState() };
    }

    this.consecutiveClutchHits = 0;
    this.bossRedSinceMs = null;
    if (this.state.active) {
      return this.scheduleOrRelease(signal.tsMs, 'signal cleared');
    }
    return { changed: false, action: 'none', state: this.getState() };
  }

  /** Evaluates pending clutch hold timer so callers can release smoothly on a tick. */
  public tick(nowMs: number): FocusTransition {
    if (!this.state.active) {
      return { changed: false, action: 'none', state: this.getState() };
    }
    if (this.state.kind === 'clutch' && this.holdReleaseAtMs !== null && nowMs >= this.holdReleaseAtMs) {
      return this.releaseNow();
    }
    if (
      this.state.kind === 'hard_boss' &&
      this.bossLastSeenMs !== null &&
      nowMs - this.bossLastSeenMs >= this.config.bossReleaseMs
    ) {
      this.bossLastSeenMs = null;
      return this.releaseNow();
    }
    return { changed: false, action: 'none', state: this.getState() };
  }

  private matchesHardBoss(bossName?: string): string | null {
    if (!bossName) return null;
    const clean = bossName.trim().toLowerCase();
    if (!clean) return null;
    for (const candidate of this.config.hardBossMatchers) {
      if (clean.includes(candidate.trim().toLowerCase())) {
        return candidate;
      }
    }
    return null;
  }

  private engage(kind: FocusSignalKind, packId: string, reason: string, nowMs: number): FocusTransition {
    this.holdReleaseAtMs = null;
    this.state = {
      active: true,
      kind,
      reason,
      packId,
      engagedAtMs: nowMs,
      holdUntilMs: null,
    };
    return { changed: true, action: 'engage', state: this.getState() };
  }

  private scheduleOrRelease(nowMs: number, reason: string): FocusTransition {
    if (!this.state.active) {
      return { changed: false, action: 'none', state: this.getState() };
    }
    if (this.config.clutchHoldMs <= 0) {
      return this.releaseNow();
    }
    if (this.holdReleaseAtMs === null) {
      this.holdReleaseAtMs = nowMs + this.config.clutchHoldMs;
      this.state.holdUntilMs = this.holdReleaseAtMs;
      this.state.reason = `${reason} (holding)`;
      return { changed: false, action: 'none', state: this.getState() };
    }
    if (nowMs >= this.holdReleaseAtMs) {
      return this.releaseNow();
    }
    return { changed: false, action: 'none', state: this.getState() };
  }

  private releaseNow(): FocusTransition {
    this.holdReleaseAtMs = null;
    this.state = {
      active: false,
      kind: 'none',
      reason: null,
      packId: null,
      engagedAtMs: null,
      holdUntilMs: null,
    };
    return { changed: true, action: 'release', state: this.getState() };
  }
}
