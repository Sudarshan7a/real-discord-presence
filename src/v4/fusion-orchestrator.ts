import type { ChannelId, GameDossier } from '../shared/dossier-schema';
import { PrestigeGate } from './prestige-gate';
import type { TelemetryBus } from './telemetry-bus';
import {
  CHANNEL_AUTHORITY_WEIGHTS,
  type FusedFieldProvenance,
  type FusedGameState,
  type PrestigePolicy,
  type PrestigeVerdict,
} from './telemetry-types';

export interface FusionOrchestratorOptions {
  dwellMs?: number;
  publishThrottleMs?: number;
  prestigeGate?: PrestigeGate;
}

export interface OrchestratedUpdate {
  fused: FusedGameState;
  verdict: PrestigeVerdict;
  shouldPublish: boolean;
  publishBlockedReason: string | null;
}

interface PackSessionState {
  committedMode: string;
  modeEnteredAtMs: number;
  lastPublishAtMs: number;
  pendingMode: string | null;
  pendingModeSinceMs: number;
}

export class FusionOrchestrator {
  private readonly dwellMs: number;
  private readonly publishThrottleMs: number;
  private readonly prestigeGate: PrestigeGate;
  private readonly sessions = new Map<string, PackSessionState>();
  private prestigePolicy: PrestigePolicy = 'strict';

  constructor(
    private readonly bus: TelemetryBus,
    opts: FusionOrchestratorOptions = {}
  ) {
    this.dwellMs = opts.dwellMs ?? 3000;
    this.publishThrottleMs = opts.publishThrottleMs ?? 4000;
    this.prestigeGate = opts.prestigeGate ?? new PrestigeGate();
  }

  public setPrestigePolicy(policy: PrestigePolicy): void {
    this.prestigePolicy = policy;
  }

  public getPrestigePolicy(): PrestigePolicy {
    return this.prestigePolicy;
  }

  public evaluate(dossier: GameDossier, nowMs = Date.now()): OrchestratedUpdate {
    const activeSignals = this.bus.getActiveSignals(dossier.packId, nowMs);
    const fields: Record<string, unknown> = {};
    const fieldProvenance: Record<string, FusedFieldProvenance> = {};
    const activeChannels: ChannelId[] = [];

    for (const sig of activeSignals) {
      if (!activeChannels.includes(sig.channel)) {
        activeChannels.push(sig.channel);
      }
      const weight = CHANNEL_AUTHORITY_WEIGHTS[sig.channel];
      const expiresAtMs = sig.tsMs + sig.ttlMs;

      for (const [fieldKey, val] of Object.entries(sig.fields)) {
        if (val === undefined || val === null || val === '') continue;
        const existing = fieldProvenance[fieldKey];
        if (!existing || weight > existing.weight || (weight === existing.weight && sig.tsMs >= existing.tsMs)) {
          fields[fieldKey] = val;
          fieldProvenance[fieldKey] = {
            value: val,
            channel: sig.channel,
            weight,
            tsMs: sig.tsMs,
            expiresAtMs,
          };
        }
      }
    }

    const rawMode =
      typeof fields['mode'] === 'string' && fields['mode'].trim().length > 0
        ? fields['mode'].trim()
        : activeSignals.length === 0
          ? 'In Menus'
          : 'In Match';

    const session = this.sessions.get(dossier.packId) ?? {
      committedMode: rawMode,
      modeEnteredAtMs: nowMs,
      lastPublishAtMs: 0,
      pendingMode: null,
      pendingModeSinceMs: 0,
    };

    const isHardTransition =
      fields['matchEnd'] === true ||
      rawMode.toLowerCase() === 'in menus' ||
      rawMode.toLowerCase() === 'menus' ||
      activeSignals.length === 0;

    let modeChanged = false;
    if (rawMode !== session.committedMode) {
      if (isHardTransition || nowMs - session.modeEnteredAtMs >= this.dwellMs) {
        session.committedMode = rawMode;
        session.modeEnteredAtMs = nowMs;
        session.pendingMode = null;
        modeChanged = true;
      } else {
        if (session.pendingMode !== rawMode) {
          session.pendingMode = rawMode;
          session.pendingModeSinceMs = nowMs;
        } else if (nowMs - session.pendingModeSinceMs >= this.dwellMs) {
          session.committedMode = rawMode;
          session.modeEnteredAtMs = nowMs;
          session.pendingMode = null;
          modeChanged = true;
        }
      }
    } else {
      session.pendingMode = null;
    }

    const fused: FusedGameState = {
      packId: dossier.packId,
      mode: session.committedMode,
      fields: { ...fields, mode: session.committedMode },
      fieldProvenance,
      activeChannels,
      updatedAtMs: nowMs,
    };

    const verdict = this.prestigeGate.evaluate(dossier, fused.fields, this.prestigePolicy);

    let shouldPublish = false;
    let publishBlockedReason: string | null = null;
    if (modeChanged || session.lastPublishAtMs === 0) {
      shouldPublish = true;
    } else if (nowMs - session.lastPublishAtMs >= this.publishThrottleMs) {
      shouldPublish = true;
    } else {
      publishBlockedReason = `IPC throttled (${Math.max(0, this.publishThrottleMs - (nowMs - session.lastPublishAtMs))}ms remaining)`;
    }

    if (shouldPublish) {
      session.lastPublishAtMs = nowMs;
    }
    this.sessions.set(dossier.packId, session);

    this.bus.recordEvent({
      tsMs: nowMs,
      type: 'prestige',
      packId: dossier.packId,
      summary: verdict.suppressed
        ? `Prestige suppressed: ${verdict.reason}`
        : `Prestige promoted: ${verdict.reason}`,
      verdict: {
        promoted: verdict.promoted,
        suppressed: verdict.suppressed,
        gateId: verdict.gateId,
        reason: verdict.reason,
      },
      fields: verdict.sanitizedFields,
    });

    return { fused, verdict, shouldPublish, publishBlockedReason };
  }

  public clearSession(packId: string): void {
    this.sessions.delete(packId);
  }
}
