import { useEffect, useState } from 'react';
import { Headphones, Music2, RotateCcw, ShieldAlert } from 'lucide-react';
import type { AudioAutomationSnapshot, SmtcNowPlaying } from '../../../v4/audio/schemas';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { SpatialVoiceStage } from '@/components/audio/SpatialVoiceStage';

export function FocusDuckingPanel() {
  const [snap, setSnap] = useState<AudioAutomationSnapshot | null>(null);
  const [nowPlaying, setNowPlaying] = useState<SmtcNowPlaying | null>(null);

  useEffect(() => {
    const api = window.presenceApi;
    if (!api) return;
    let active = true;
    void api.getAudioSnapshot().then((s) => {
      if (active) setSnap(s);
    });
    const unsub = api.onAudioStateChanged((next) => {
      if (active) setSnap(next);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  if (!snap) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-xs text-muted-foreground">
        Loading audio &amp; spatial voice studio...
      </div>
    );
  }

  const focus = snap.focusConfig;
  const api = window.presenceApi;

  const updateFocus = (patch: Partial<typeof focus>) => {
    void api?.updateAudioFocusConfig(patch).then(setSnap);
  };

  const refreshMedia = () => {
    void api?.getNowPlayingMedia().then(setNowPlaying);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Headphones className="size-4 text-sky-400" strokeWidth={1.75} />
          <h2 className="text-sm font-semibold">Focus Auto-Ducking &amp; Spatial Voice</h2>
          <Badge variant="outline" size="sm" className="font-mono text-[10px] tabular-nums">
            {snap.activeTier}
          </Badge>
          {snap.focus.active ? (
            <Badge variant="default" size="sm" className="bg-amber-500/20 text-amber-300 text-[10px]">
              {snap.focus.reason ?? 'Focus Active'}
            </Badge>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="xs" variant="outline" onClick={refreshMedia}>
            <Music2 className="size-3" strokeWidth={1.75} />
            <span>Check SMTC</span>
          </Button>
          <Button size="xs" variant="outline" onClick={() => void api?.restoreAllAudio().then(setSnap)}>
            <RotateCcw className="size-3" strokeWidth={1.75} />
            <span>Restore All</span>
          </Button>
        </div>
      </div>

      {nowPlaying ? (
        <div className="flex items-center justify-between rounded-lg border border-border bg-card/60 px-3 py-2 text-xs">
          <span className="truncate font-medium">
            {nowPlaying.title}
            {nowPlaying.artist ? ` — ${nowPlaying.artist}` : ''}
          </span>
          <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
            {nowPlaying.playbackStatus} · {Math.floor(nowPlaying.positionMs / 1000)}s /{' '}
            {Math.floor(nowPlaying.durationMs / 1000)}s
          </span>
        </div>
      ) : null}

      <Card className="flex flex-col gap-3 border-border bg-card/70 p-4">
        <div className="flex items-center justify-between">
          <div>
            <Label className="text-xs font-medium">Clutch &amp; Hard Boss Auto-Ducking</Label>
            <p className="text-[11px] text-muted-foreground">
              Zero-OpenProcess WASAPI sidecar · ducks Discord &amp; Spotify with smooth 250ms/800ms ramps.
            </p>
          </div>
          <Switch
            checked={focus.enabled}
            onCheckedChange={(checked) => updateFocus({ enabled: Boolean(checked) })}
          />
        </div>

        <div className="grid gap-4 pt-1 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">Discord Duck Level</span>
              <span className="font-mono tabular-nums">{Math.round(focus.discordDuckFactor * 100)}%</span>
            </div>
            <Slider
              min={0}
              max={100}
              step={5}
              value={[Math.round(focus.discordDuckFactor * 100)]}
              onValueChange={(val) => {
                const v = Array.isArray(val) ? val[0] : val;
                if (typeof v === 'number') updateFocus({ discordDuckFactor: v / 100 });
              }}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">Spotify Duck Level</span>
              <span className="font-mono tabular-nums">{Math.round(focus.spotifyDuckFactor * 100)}%</span>
            </div>
            <Slider
              min={0}
              max={100}
              step={5}
              value={[Math.round(focus.spotifyDuckFactor * 100)]}
              onValueChange={(val) => {
                const v = Array.isArray(val) ? val[0] : val;
                if (typeof v === 'number') updateFocus({ spotifyDuckFactor: v / 100 });
              }}
            />
          </div>
        </div>

        {snap.lastError ? (
          <div className="flex items-center gap-1.5 text-[11px] text-amber-400">
            <ShieldAlert className="size-3.5 shrink-0" strokeWidth={1.75} />
            <span className="truncate">{snap.lastError}</span>
          </div>
        ) : null}
      </Card>

      <SpatialVoiceStage snapshot={snap} onSnapshotChange={setSnap} />
    </div>
  );
}
