import {
  CHANNEL_AUTHORITY_WEIGHTS,
  type InspectorEventEntry,
  type TelemetrySignal,
} from './telemetry-types';

export type TelemetryListener = (signal: TelemetrySignal) => void;
export type InspectorListener = (entry: InspectorEventEntry) => void;

export class TelemetryBus {
  private readonly maxHistory: number;
  private readonly history: InspectorEventEntry[] = [];
  private readonly latestByChannel = new Map<string, TelemetrySignal>();
  private readonly signalListeners = new Set<TelemetryListener>();
  private readonly inspectorListeners = new Set<InspectorListener>();
  private seq = 0;

  constructor(maxHistory = 250) {
    this.maxHistory = Math.max(10, maxHistory);
  }

  public publish(signal: TelemetrySignal): void {
    const key = `${signal.packId}:${signal.channel}`;
    this.latestByChannel.set(key, signal);

    this.recordEvent({
      tsMs: signal.tsMs,
      type: 'signal',
      packId: signal.packId,
      channel: signal.channel,
      summary: `${signal.channel} (${signal.source ?? 'live'}) emitted ${Object.keys(signal.fields).join(', ') || 'heartbeat'}`,
      fields: { ...signal.fields },
    });

    for (const listener of this.signalListeners) {
      listener(signal);
    }
  }

  public recordEvent(entry: Omit<InspectorEventEntry, 'seq'>): InspectorEventEntry {
    const full: InspectorEventEntry = {
      ...entry,
      seq: ++this.seq,
    };
    this.history.push(full);
    if (this.history.length > this.maxHistory) {
      this.history.splice(0, this.history.length - this.maxHistory);
    }
    for (const listener of this.inspectorListeners) {
      listener(full);
    }
    return full;
  }

  public getActiveSignals(packId: string, nowMs = Date.now()): TelemetrySignal[] {
    const active: TelemetrySignal[] = [];
    for (const [key, sig] of this.latestByChannel.entries()) {
      if (!key.startsWith(`${packId}:`)) continue;
      if (nowMs <= sig.tsMs + sig.ttlMs) {
        active.push(sig);
      } else {
        this.latestByChannel.delete(key);
      }
    }
    active.sort(
      (a, b) => CHANNEL_AUTHORITY_WEIGHTS[b.channel] - CHANNEL_AUTHORITY_WEIGHTS[a.channel]
    );
    return active;
  }

  public getHistory(limit = this.maxHistory): InspectorEventEntry[] {
    if (limit <= 0) return [];
    return this.history.slice(-limit);
  }

  public subscribe(listener: TelemetryListener): () => void {
    this.signalListeners.add(listener);
    return () => {
      this.signalListeners.delete(listener);
    };
  }

  public subscribeInspector(listener: InspectorListener): () => void {
    this.inspectorListeners.add(listener);
    return () => {
      this.inspectorListeners.delete(listener);
    };
  }

  public clearPack(packId: string): void {
    for (const key of Array.from(this.latestByChannel.keys())) {
      if (key.startsWith(`${packId}:`)) {
        this.latestByChannel.delete(key);
      }
    }
  }

  public clear(): void {
    this.history.length = 0;
    this.latestByChannel.clear();
  }
}
