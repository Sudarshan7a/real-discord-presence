import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toastManager } from '@/components/ui/toast';
import { queryCommandPalette } from '@/features/command/searchIndex';
import { usePresenceStore } from '@/store/usePresenceStore';

export function DsWorkbench() {
  const [benchMs, setBenchMs] = useState<number | null>(null);
  const [benchHits, setBenchHits] = useState<number>(0);

  if (!import.meta.env.DEV) return null;

  const fireMockOffer = () => {
    usePresenceStore.setState({
      pendingOffer: {
        id: `mock-${Date.now()}`,
        gameId: 'genshin-impact',
        gameTitle: 'Genshin Impact',
        activityLabel: 'Stygian Onslaught · Dire',
        cluster: 'D',
        detectedAtMs: Date.now(),
      },
    });
    toastManager.add({
      id: 'presence-detected-offer',
      type: 'info',
      title: 'Detected: Genshin Impact — Stygian Onslaught',
      description: 'Simulated Cluster D offer while Manual Lock is active.',
    });
  };

  const triggerGraceTtl = () => {
    usePresenceStore.setState((s) => ({
      arbitrator: {
        ...s.arbitrator,
        graceTtlEndsAtMs: Date.now() + 90_000,
      },
    }));
  };

  const toggleElevationWarn = () => {
    usePresenceStore.setState((s) => ({
      arbitrator: {
        ...s.arbitrator,
        adminElevationMismatch: !s.arbitrator.adminElevationMismatch,
      },
    }));
  };

  const runSearchBenchmark = () => {
    const res = queryCommandPalette('genshin stygian dire', {
      activeGameId: null,
      selectedGameId: null,
    });
    setBenchMs(Number(res.elapsedMs.toFixed(2)));
    setBenchHits((res.activities?.length ?? 0) + (res.games?.length ?? 0));
  };

  return (
    <ScrollArea className="h-full bg-background p-5">
      <div className="mx-auto flex max-w-4xl flex-col gap-5">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div>
            <h1 className="text-base font-semibold text-foreground">
              Dev Design System Workbench
            </h1>
            <p className="text-xs text-muted-foreground">
              Gated behind import.meta.env.DEV — stripped from production builds.
            </p>
          </div>
          <Badge variant="info" size="sm" className="font-mono">
            DEV ONLY
          </Badge>
        </div>

        {/* 3-Theme Side-by-Side Matrix */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {(['obsidian', 'oled', 'discord-slate'] as const).map((t) => (
            <div
              key={t}
              data-theme={t}
              className="rounded-lg border border-border bg-background p-3 text-foreground"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="font-mono text-xs font-semibold uppercase">{t}</span>
                <Badge variant="outline" size="sm">1px Rim</Badge>
              </div>
              <div className="rounded-md border border-border bg-card p-2.5 text-xs text-muted-foreground">
                Surface contrast check in {t}
              </div>
            </div>
          ))}
        </div>

        {/* Arbitrator & Toast Simulator */}
        <div className="flex flex-wrap gap-2 rounded-lg border border-border bg-card/50 p-3">
          <Button size="sm" variant="outline" onClick={fireMockOffer}>
            Simulate Cluster D Offer Toast
          </Button>
          <Button size="sm" variant="outline" onClick={triggerGraceTtl}>
            Trigger 90s Grace TTL
          </Button>
          <Button size="sm" variant="outline" onClick={toggleElevationWarn}>
            Toggle Elevation Mismatch
          </Button>
          <Button size="sm" variant="secondary" onClick={runSearchBenchmark}>
            Benchmark Ctrl+K Search
          </Button>
          {benchMs !== null ? (
            <Badge variant="outline" size="sm" className="font-mono tabular-nums">
              {benchMs} ms ({benchHits} hits)
            </Badge>
          ) : null}
        </div>
      </div>
    </ScrollArea>
  );
}
