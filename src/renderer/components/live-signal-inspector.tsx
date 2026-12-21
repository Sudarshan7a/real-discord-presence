import { useEffect, useMemo, useState } from 'react';
import { Activity, Copy, ShieldCheck, ShieldOff, X } from 'lucide-react';
import type { InspectorEventEntry, PrestigePolicy } from '../../v4/telemetry-types';
import type { PriorityRegistryDiagnostics } from '../../native-engine/priority-registry-types';
import { PriorityRegistryInspectorStrip } from './PriorityRegistryInspectorStrip';
import { sanitizeInspectorExport } from '../../v4/inspector-utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { toastManager } from '@/components/ui/toast';
import { cn } from '@/lib/utils';

interface LiveSignalInspectorProps {
  open: boolean;
  onClose: () => void;
}

const POLICIES: PrestigePolicy[] = ['strict', 'balanced', 'off'];

export function LiveSignalInspector({ open, onClose }: LiveSignalInspectorProps) {
  const [events, setEvents] = useState<InspectorEventEntry[]>([]);
  const [policy, setPolicy] = useState<PrestigePolicy>('strict');
  const [activeDossiers, setActiveDossiers] = useState(0);
  const [priorityDiagnostics, setPriorityDiagnostics] =
    useState<PriorityRegistryDiagnostics | null>(null);

  useEffect(() => {
    if (!open) return;
    const api = window.presenceApi;
    if (!api) return;

    void api.subscribeV4Inspector().then((snap) => {
      setEvents(snap.history);
      setPolicy(snap.prestigePolicy);
      setActiveDossiers(snap.activeDossiers);
    });

    const unsub = api.onV4InspectorEvent((entry) => {
      setEvents((prev) => [...prev.slice(-249), entry]);
    });
    void api.priorityRegistry?.getDiagnostics().then((d) => {
      if (d) setPriorityDiagnostics(d);
    });
    const unsubPriority = api.priorityRegistry?.onDiagnosticsUpdated((d) => {
      setPriorityDiagnostics(d);
    });
    return () => {
      unsub();
      unsubPriority?.();
      void api.unsubscribeV4Inspector?.();
    };
  }, [open]);

  const latestVerdict = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i--) {
      if (events[i]?.verdict) return events[i]!.verdict;
    }
    return null;
  }, [events]);

  if (!open) return null;

  const handlePolicyChange = async (next: PrestigePolicy) => {
    setPolicy(next);
    await window.presenceApi?.setV4PrestigePolicy(next);
  };

  const handleCopyJson = async () => {
    const clean = sanitizeInspectorExport(events);
    await navigator.clipboard.writeText(clean);
    toastManager.add({
      type: 'success',
      title: 'Sanitized Inspector JSON Copied',
      description: `${events.length} telemetry events exported with local paths redacted.`,
    });
  };

  return (
    <aside
      data-slot="v4-live-signal-inspector"
      className="fixed right-3 bottom-14 top-12 z-40 flex w-[380px] flex-col rounded-xl border border-border bg-sidebar/98 shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Activity className="size-4 text-sky-400" strokeWidth={1.75} />
          <span className="text-xs font-semibold">Live Signal Inspector</span>
          <Badge variant="outline" size="sm" className="font-mono text-[10px] tabular-nums">
            {activeDossiers} dossiers
          </Badge>
        </div>
        <div className="flex items-center gap-1">
          <Button size="icon-xs" variant="ghost" onClick={() => void handleCopyJson()} aria-label="Copy sanitized JSON">
            <Copy className="size-3.5" strokeWidth={1.75} />
          </Button>
          <Button size="icon-xs" variant="ghost" onClick={onClose} aria-label="Close Live Signal Inspector">
            <X className="size-3.5" strokeWidth={1.75} />
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2">
        <span className="text-[11px] text-muted-foreground">Prestige Gate</span>
        <SegmentedControl size="sm">
          {POLICIES.map((p) => (
            <SegmentedControlItem
              key={p}
              aria-pressed={policy === p}
              data-selected={policy === p ? '' : undefined}
              onClick={() => void handlePolicyChange(p)}
            >
              {p}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </div>

      {latestVerdict ? (
        <div className="flex items-center gap-2 border-b border-border bg-card/50 px-3.5 py-2 text-[11px]">
          {latestVerdict.suppressed ? (
            <ShieldOff className="size-3.5 shrink-0 text-amber-400" strokeWidth={1.75} />
          ) : (
            <ShieldCheck className="size-3.5 shrink-0 text-emerald-400" strokeWidth={1.75} />
          )}
          <span className="truncate font-medium">
            {latestVerdict.suppressed ? 'Suppressed' : 'Promoted'} · {latestVerdict.reason}
          </span>
        </div>
      ) : null}

      {priorityDiagnostics ? (
        <div className="border-b border-border px-3 py-2">
          <PriorityRegistryInspectorStrip diagnostics={priorityDiagnostics} />
        </div>
      ) : null}

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-1.5 p-3">
          {events.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              Waiting for C1–C6 telemetry signals...
            </div>
          ) : (
            events
              .slice()
              .reverse()
              .map((ev) => (
                <div
                  key={ev.seq}
                  className="flex flex-col gap-1 rounded-lg border border-border/70 bg-card/60 px-2.5 py-2 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {ev.channel ? (
                        <Badge
                          variant="outline"
                          size="sm"
                          className={cn(
                            'font-mono text-[10px]',
                            ev.channel === 'C1' && 'border-emerald-500/50 text-emerald-400',
                            ev.channel === 'C4' && 'border-sky-500/50 text-sky-400'
                          )}
                        >
                          {ev.channel}
                        </Badge>
                      ) : null}
                      <span className="font-mono text-[10px] text-muted-foreground">{ev.packId}</span>
                    </div>
                    <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                      #{ev.seq}
                    </span>
                  </div>
                  <div className="text-foreground/90">{ev.summary}</div>
                </div>
              ))
          )}
        </div>
      </ScrollArea>
    </aside>
  );
}
