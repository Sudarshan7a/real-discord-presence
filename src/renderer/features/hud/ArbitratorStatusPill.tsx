import { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import type { PriorityLevel } from '@shared/pack-schema';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverPopup, PopoverTrigger } from '@/components/ui/popover';
import type { ClusterBadge } from '@/store/presenceTypes';
import { usePresenceStore } from '@/store/usePresenceStore';
import { cn } from '@/lib/utils';

const LAYER_STACK: Array<{ id: PriorityLevel; label: string; rank: number }> = [
  { id: 'MANUAL_LOCK', label: 'Manual Lock', rank: 1 },
  { id: 'NATIVE_YIELD', label: 'Native Yield', rank: 2 },
  { id: 'DETECTOR_TIER_A', label: 'Cluster A · Local API', rank: 3 },
  { id: 'DETECTOR_TIER_B', label: 'Cluster B · Log Tail', rank: 4 },
  { id: 'DETECTOR_TIER_C', label: 'Cluster C · Window / Mod', rank: 5 },
  { id: 'DETECTOR_TIER_D', label: 'Cluster D · Vision OCR', rank: 6 },
  { id: 'SESSION_FLOW_FALLBACK', label: 'Session Flow Fallback', rank: 7 },
];

function clusterMeta(cluster: ClusterBadge | null): { dot: string; label: string } {
  if (cluster === 'A') return { dot: 'bg-cluster-a', label: 'Cluster A · Local API' };
  if (cluster === 'B') return { dot: 'bg-cluster-b', label: 'Cluster B · Log Tail' };
  if (cluster === 'C') return { dot: 'bg-cluster-c', label: 'Cluster C · Window / Mod' };
  if (cluster === 'D') return { dot: 'bg-cluster-d', label: 'Cluster D · Vision OCR' };
  return { dot: 'bg-muted-foreground', label: 'Manual / Session Flow' };
}

export function ArbitratorStatusPill() {
  const {
    winningLayer,
    manualLock,
    yieldToNative,
    graceTtlEndsAtMs,
    cluster,
    confidence,
    lastAckMs,
    pipeIndex,
    connected,
  } = usePresenceStore(
    useShallow((s) => ({
      winningLayer: s.arbitrator.winningLayer,
      manualLock: s.arbitrator.manualLock,
      yieldToNative: s.arbitrator.yieldToNative,
      graceTtlEndsAtMs: s.arbitrator.graceTtlEndsAtMs,
      cluster: s.activePresence.cluster,
      confidence: s.activePresence.confidence,
      lastAckMs: s.ipcStatus.lastAckMs,
      pipeIndex: s.ipcStatus.pipeIndex,
      connected: s.ipcStatus.connected,
    }))
  );

  const [graceSec, setGraceSec] = useState(0);

  useEffect(() => {
    if (!graceTtlEndsAtMs || graceTtlEndsAtMs <= Date.now()) {
      setGraceSec(0);
      return;
    }
    const tick = () => {
      setGraceSec(Math.max(0, Math.ceil((graceTtlEndsAtMs - Date.now()) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [graceTtlEndsAtMs]);

  const meta = clusterMeta(cluster);
  const label = manualLock
    ? 'Manual Lock'
    : yieldToNative
      ? 'Yielded to Native'
      : meta.label;
  const isLivePulse = Boolean(cluster && cluster !== 'manual' && !manualLock && !yieldToNative);

  return (
    <div className="flex items-center gap-2">
      <Popover>
        <PopoverTrigger
          render={
            <button
              type="button"
              data-slot="arbitrator-status-pill"
              className="flex h-7 items-center gap-2 rounded-md border border-border bg-card/60 px-2 text-xs text-foreground transition-colors hover:bg-accent"
            />
          }
        >
          <span
            className={cn(
              'size-2 shrink-0 rounded-full',
              meta.dot,
              isLivePulse && 'motion-safe:animate-pulse'
            )}
          />
          <span className="font-medium">{label}</span>
          <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
            {confidence.toFixed(2)}
          </span>
        </PopoverTrigger>

        <PopoverPopup align="start" side="top" className="w-72 p-3">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">
                7-Level Priority Arbitrator
              </span>
              <Badge variant="outline" size="sm" className="font-mono text-[10px] tabular-nums">
                {connected ? `pipe-${pipeIndex ?? 0}` : 'disconnected'}
              </Badge>
            </div>

            <div className="flex flex-col gap-1">
              {LAYER_STACK.map((layer) => {
                const isWinner = layer.id === winningLayer;
                return (
                  <div
                    key={layer.id}
                    className={cn(
                      'flex items-center justify-between rounded-sm px-2 py-1 text-[11px]',
                      isWinner
                        ? 'bg-primary/15 font-medium text-foreground'
                        : 'text-muted-foreground'
                    )}
                  >
                    <span>
                      {layer.rank}. {layer.label}
                    </span>
                    {isWinner ? (
                      <Badge variant="default" size="sm" className="text-[9px]">
                        ACTIVE
                      </Badge>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t border-border pt-2 font-mono text-[10px] text-muted-foreground tabular-nums">
              <span>Confidence: {confidence.toFixed(2)}</span>
              <span>
                Last IPC: {lastAckMs ? new Date(lastAckMs).toLocaleTimeString() : '—'}
              </span>
            </div>
          </div>
        </PopoverPopup>
      </Popover>

      {graceSec > 0 ? (
        <Badge
          variant="outline"
          size="sm"
          data-slot="grace-ttl-pill"
          className="gap-1 border-warning/50 bg-warning/15 font-mono text-[10px] text-warning tabular-nums"
        >
          <ShieldAlert className="size-3" strokeWidth={1.75} />
          <span>Holding Presence · {graceSec}s</span>
        </Badge>
      ) : null}
    </div>
  );
}
