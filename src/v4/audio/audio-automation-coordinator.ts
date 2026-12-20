import { EventEmitter } from 'node:events';
import { FocusModeEngine } from './focus-mode-engine';
import {
  SpatialVoiceConfigSchema,
  type AudioAutomationSnapshot,
  type AudioTier,
  type FocusModeConfig,
  type FocusSignal,
  type SmtcNowPlaying,
  type SpatialVoiceConfig,
  type VoiceApplyCommand,
  type VoiceParticipant,
} from './schemas';
import { buildDuckTargetsMap, buildRestoreVoiceBatch, planVoiceBatch } from './voice-stage-planner';
import { VoiceRpcBackend } from './voice-rpc-backend';
import type { WasapiSidecarClient } from './wasapi-sidecar-client';

export interface VoiceBridgePort {
  isConnected(): boolean;
  isVoiceCapable(): boolean;
  sendVoiceBatch(commands: VoiceApplyCommand[]): void;
  sendVoiceRestoreAll(): void;
}

export interface AudioAutomationCoordinatorOptions {
  wasapiClient: WasapiSidecarClient;
  bridgePort?: VoiceBridgePort;
  rpcBackend?: VoiceRpcBackend;
}

/**
 * 3-Tier Audio & Spatial Voice coordinator:
 * - Tier 1: Engine B Console Bridge (`voice:applyBatch` / `AUDIO_SET_LOCAL_PAN`)
 * - Tier 2: Optional Official Local RPC (`SET_USER_VOICE_SETTINGS`)
 * - Tier 3: Process-free WASAPI Sidecar (always ducks Spotify; fallback for Discord)
 */
export class AudioAutomationCoordinator extends EventEmitter {
  private readonly focusEngine = new FocusModeEngine();
  private readonly rpcBackend: VoiceRpcBackend;
  private spatialConfig: SpatialVoiceConfig = SpatialVoiceConfigSchema.parse({});
  private participants: VoiceParticipant[] = [];
  private activeTier: AudioTier = 'idle';
  private lastError: string | null = null;
  private holdTimer: NodeJS.Timeout | null = null;

  constructor(private readonly opts: AudioAutomationCoordinatorOptions) {
    super();
    this.rpcBackend = opts.rpcBackend ?? new VoiceRpcBackend();
  }

  public getSnapshot(): AudioAutomationSnapshot {
    return {
      focus: this.focusEngine.getState(),
      focusConfig: this.focusEngine.getConfig(),
      spatialConfig: { ...this.spatialConfig },
      participants: this.participants.map((p) => ({ ...p })),
      activeTier: this.activeTier,
      wasapiRunning: this.opts.wasapiClient.isRunning(),
      bridgeVoiceCapable: Boolean(this.opts.bridgePort?.isConnected() && this.opts.bridgePort.isVoiceCapable()),
      rpcConnected: this.rpcBackend.isConnected(),
      lastError: this.lastError ?? this.opts.wasapiClient.getLastError(),
    };
  }

  public updateFocusConfig(patch: Partial<FocusModeConfig>): AudioAutomationSnapshot {
    const next = this.focusEngine.updateConfig(patch);
    if (!next.enabled) {
      this.restoreAll();
    }
    this.emitSnapshot();
    return this.getSnapshot();
  }

  public async updateSpatialConfig(patch: Partial<SpatialVoiceConfig>): Promise<AudioAutomationSnapshot> {
    this.spatialConfig = SpatialVoiceConfigSchema.parse({ ...this.spatialConfig, ...patch });
    if (this.spatialConfig.enabled && this.spatialConfig.rpcClientId && this.spatialConfig.rpcAccessToken) {
      await this.rpcBackend.connect(this.spatialConfig.rpcClientId, this.spatialConfig.rpcAccessToken);
    } else if (!this.spatialConfig.enabled && this.rpcBackend.isConnected()) {
      await this.rpcBackend.disconnect();
    }
    if (this.spatialConfig.enabled) {
      this.applyVoiceStage();
    } else {
      this.restoreVoiceOnly();
    }
    this.emitSnapshot();
    return this.getSnapshot();
  }

  public setParticipants(participants: VoiceParticipant[]): AudioAutomationSnapshot {
    this.participants = participants.map((p) => ({ ...p }));
    if (this.spatialConfig.enabled) {
      this.applyVoiceStage();
    }
    this.emitSnapshot();
    return this.getSnapshot();
  }

  public ingestFocusSignal(signal: FocusSignal): AudioAutomationSnapshot {
    const res = this.focusEngine.ingest(signal);
    if (res.action === 'engage') {
      this.clearHoldTimer();
      this.engageDuckAndVip();
    } else if (res.action === 'release') {
      this.clearHoldTimer();
      this.releaseDuckAndVip();
    } else if (res.state.holdUntilMs !== null) {
      this.scheduleHoldTick(res.state.holdUntilMs - signal.tsMs);
    }
    if (res.changed || res.state.holdUntilMs !== null) {
      this.emitSnapshot();
    }
    return this.getSnapshot();
  }

  public restoreAll(): AudioAutomationSnapshot {
    this.clearHoldTimer();
    this.focusEngine.reset();
    this.releaseDuckAndVip();
    this.opts.wasapiClient.restoreAll(0);
    this.activeTier = 'idle';
    this.emitSnapshot();
    return this.getSnapshot();
  }

  public queryNowPlaying(): Promise<SmtcNowPlaying | null> {
    return this.opts.wasapiClient.querySmtc();
  }

  public async shutdown(): Promise<void> {
    this.clearHoldTimer();
    this.opts.bridgePort?.sendVoiceRestoreAll();
    this.opts.wasapiClient.stop();
    await this.rpcBackend.disconnect();
  }

  private resolveVoiceTier(): AudioTier {
    if (this.opts.bridgePort?.isConnected() && this.opts.bridgePort.isVoiceCapable()) {
      return 'tier1_bridge';
    }
    if (this.rpcBackend.isConnected()) {
      return 'tier2_rpc';
    }
    return 'tier3_wasapi';
  }

  private engageDuckAndVip(): void {
    const focusCfg = this.focusEngine.getConfig();
    const tier = this.resolveVoiceTier();
    this.activeTier = tier;

    // Tier 3 always ducks Spotify; ducks Discord.exe when Tier 1/2 cannot apply VIP pass-through.
    const duckTargets = buildDuckTargetsMap(focusCfg, tier === 'tier3_wasapi');
    this.opts.wasapiClient.duck(duckTargets, focusCfg.duckRampMs);

    if (tier !== 'tier3_wasapi' && this.participants.length > 0) {
      const batch = planVoiceBatch({
        participants: this.participants,
        maxSpread: this.spatialConfig.maxSpread,
        clutchActive: true,
        vipDuckFactor: focusCfg.vipDuckFactor,
        nonVipDuckFactor: focusCfg.nonVipDuckFactor,
      });
      this.dispatchVoiceBatch(tier, batch);
    }
  }

  private releaseDuckAndVip(): void {
    const focusCfg = this.focusEngine.getConfig();
    const tier = this.resolveVoiceTier();
    this.opts.wasapiClient.restoreAll(focusCfg.restoreRampMs);

    if (tier === 'tier1_bridge') {
      this.opts.bridgePort?.sendVoiceRestoreAll();
    } else if (tier === 'tier2_rpc' && this.participants.length > 0) {
      this.rpcBackend.applyBatch(buildRestoreVoiceBatch(this.participants));
    }

    if (this.spatialConfig.enabled && this.participants.length > 0 && tier !== 'tier3_wasapi') {
      this.applyVoiceStage();
    } else {
      this.activeTier = 'idle';
    }
  }

  private applyVoiceStage(): void {
    const tier = this.resolveVoiceTier();
    if (tier === 'tier3_wasapi') return;
    const focusCfg = this.focusEngine.getConfig();
    const batch = planVoiceBatch({
      participants: this.participants,
      maxSpread: this.spatialConfig.maxSpread,
      clutchActive: this.focusEngine.getState().active,
      vipDuckFactor: focusCfg.vipDuckFactor,
      nonVipDuckFactor: focusCfg.nonVipDuckFactor,
    });
    this.activeTier = tier;
    this.dispatchVoiceBatch(tier, batch);
  }

  private restoreVoiceOnly(): void {
    const tier = this.resolveVoiceTier();
    if (tier === 'tier1_bridge') {
      this.opts.bridgePort?.sendVoiceRestoreAll();
    } else if (tier === 'tier2_rpc' && this.participants.length > 0) {
      this.rpcBackend.applyBatch(buildRestoreVoiceBatch(this.participants));
    }
  }

  private dispatchVoiceBatch(tier: AudioTier, batch: VoiceApplyCommand[]): void {
    if (tier === 'tier1_bridge') {
      this.opts.bridgePort?.sendVoiceBatch(batch);
    } else if (tier === 'tier2_rpc') {
      this.rpcBackend.applyBatch(batch);
    }
  }

  private scheduleHoldTick(delayMs: number): void {
    this.clearHoldTimer();
    const wait = Math.max(50, delayMs);
    this.holdTimer = setTimeout(() => {
      this.holdTimer = null;
      const res = this.focusEngine.tick(Date.now());
      if (res.action === 'release') {
        this.releaseDuckAndVip();
        this.emitSnapshot();
      }
    }, wait);
    this.holdTimer.unref();
  }

  private clearHoldTimer(): void {
    if (this.holdTimer) {
      clearTimeout(this.holdTimer);
      this.holdTimer = null;
    }
  }

  private emitSnapshot(): void {
    this.emit('stateChanged', this.getSnapshot());
  }
}
