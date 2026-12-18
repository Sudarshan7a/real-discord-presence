import { useEffect, useState } from 'react';
import { Lock, Maximize2, Pin, PowerOff, Radio, Unlock, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { resolveActivityAssetUrl, resolveGameIconUrl } from '@shared/bundled-icons';
import { isStrictHttpsUrl } from '@shared/pack-schema';
import { executeAction } from '@/actions/actionRegistry';
import { Button } from '@/components/ui/button';
import { Toolbar } from '@/components/ui/toolbar';
import { getGameInitials, getMonogramColors } from '@/features/library/types';
import { resolveActivePack } from '@/features/library/resolveActivePack';
import { MiniQuickPresetMenu } from '@/features/mini/MiniQuickPresetMenu';
import { ElapsedTimer } from '@/features/preview/ElapsedTimer';
import { useResolvedGameIcon } from '@/hooks/useResolvedGameIcon';
import { usePresenceStore } from '@/store/usePresenceStore';
import { cn } from '@/lib/utils';

export function CompanionMiniWindow() {
  const [pinnedOnTop, setPinnedOnTop] = useState(true);
  const {
    gameId,
    gameTitle,
    details,
    state,
    cluster,
    partySize,
    partyMax,
    soloLocked,
    largeImageUrl,
    activityStartedAtMs,
    sessionStartedAtMs,
    manualLock,
    yieldToNative,
  } = usePresenceStore(
    useShallow((s) => ({
      gameId: s.activePresence.gameId,
      gameTitle: s.activePresence.gameTitle,
      details: s.activePresence.details,
      state: s.activePresence.state,
      cluster: s.activePresence.cluster,
      partySize: s.activePresence.partySize,
      partyMax: s.activePresence.partyMax,
      soloLocked: s.activePresence.soloLocked,
      largeImageUrl: s.activePresence.largeImageUrl,
      activityStartedAtMs: s.activePresence.activityStartedAtMs,
      sessionStartedAtMs: s.activePresence.sessionStartedAtMs,
      manualLock: s.arbitrator.manualLock,
      yieldToNative: s.arbitrator.yieldToNative,
    }))
  );

  const statusText = manualLock
    ? 'LOCKED'
    : yieldToNative
      ? 'YIELDED'
      : cluster && cluster !== 'manual'
        ? `LIVE · Cluster ${cluster}`
        : 'MANUAL';

  const dotClass =
    cluster === 'A'
      ? 'bg-cluster-a'
      : cluster === 'B'
        ? 'bg-cluster-b'
        : cluster === 'C'
          ? 'bg-cluster-c'
          : cluster === 'D'
            ? 'bg-cluster-d'
            : 'bg-muted-foreground';

  const games = usePresenceStore((s) => s.games);
  const packs = usePresenceStore((s) => s.packs);
  const { pack: activePack, savedGame: activeSaved } = resolveActivePack({
    selectedGameId: null,
    activeGameId: gameId,
    packs,
    games,
  });
  const effectiveAppId = activeSaved?.clientId || activePack?.discordAppId || null;
  const { iconUrl: lazyIcon } = useResolvedGameIcon(gameId, effectiveAppId, activeSaved?.iconUrl);
  const resolvedCoverUrl = resolveActivityAssetUrl(
    largeImageUrl,
    effectiveAppId,
    undefined,
    lazyIcon ?? resolveGameIconUrl(gameId, effectiveAppId, activeSaved?.iconUrl)
  );
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [resolvedCoverUrl]);

  const title = gameTitle ?? 'No Active Presence';
  const monogram = getMonogramColors(gameId ?? title);
  const hasHttpsCover = Boolean(resolvedCoverUrl && isStrictHttpsUrl(resolvedCoverUrl) && !imgFailed);
  const partyText =
    partySize && partyMax && !soloLocked ? ` (${partySize}/${partyMax})` : '';

  const handleToggleAlwaysOnTop = async () => {
    const next = !pinnedOnTop;
    setPinnedOnTop(next);
    await window.presenceApi?.setAlwaysOnTop(next);
  };

  return (
    <div
      data-slot="companion-mini-window"
      className="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground select-none"
    >
      {/* Top Drag Bar (28px) */}
      <header className="flex h-[28px] shrink-0 items-center justify-between border-b border-border bg-sidebar px-2.5 [-webkit-app-region:drag]">
        <div className="flex items-center gap-1.5">
          <span className={cn('size-2 rounded-full', dotClass)} />
          <span className="font-mono text-[10px] font-semibold tracking-wide text-muted-foreground">
            {statusText}
          </span>
        </div>

        <div className="flex items-center gap-0.5 [-webkit-app-region:no-drag]">
          <Button
            size="icon-xs"
            variant={pinnedOnTop ? 'secondary' : 'ghost'}
            aria-label="Toggle always on top"
            onClick={() => void handleToggleAlwaysOnTop()}
            className="size-5"
          >
            <Pin className="size-3" strokeWidth={1.75} />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Restore full studio"
            onClick={() => void window.presenceApi?.setMiniMode(false)}
            className="size-5"
          >
            <Maximize2 className="size-3" strokeWidth={1.75} />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Close mini mode"
            onClick={() => void window.presenceApi?.closeWindow()}
            className="size-5"
          >
            <X className="size-3" strokeWidth={1.75} />
          </Button>
        </div>
      </header>

      {/* Presence Hero Strip */}
      <div className="flex min-h-0 flex-1 items-center gap-3 px-3 py-2.5">
        <div className="relative size-12 shrink-0 overflow-hidden rounded-md border border-border">
          {hasHttpsCover ? (
            <img
              src={resolvedCoverUrl ?? undefined}
              alt={title}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="size-full object-cover"
            />
          ) : (
            <div
              className="flex size-full items-center justify-center text-xs font-semibold"
              style={{ backgroundColor: monogram.bg, color: monogram.fg }}
            >
              {getGameInitials(title)}
            </div>
          )}
          <span
            className={cn(
              'absolute right-0.5 bottom-0.5 size-2 rounded-full ring-1 ring-background',
              dotClass
            )}
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="truncate text-[13px] font-semibold text-foreground">{title}</div>
          <div className="truncate text-xs text-muted-foreground">
            {details || 'Ready to broadcast'}
          </div>
          <div className="truncate text-[11px] text-muted-foreground/80">
            {(state || 'Idle') + partyText}
          </div>
          <ElapsedTimer
            startMs={activityStartedAtMs ?? sessionStartedAtMs}
            className="text-[11px] text-foreground/90"
          />
        </div>
      </div>

      {/* Bottom Quick Action Toolbar (40px) */}
      <Toolbar className="flex h-[40px] w-full shrink-0 items-center justify-between border-t border-border bg-sidebar/80 px-2.5">
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant={manualLock ? 'default' : 'outline'}
            aria-label="Toggle Manual Lock"
            onClick={() => void executeAction('presence.toggleManualLock')}
            className="h-7 px-2"
          >
            {manualLock ? <Lock className="size-3" /> : <Unlock className="size-3" />}
          </Button>
          <Button
            size="sm"
            variant={yieldToNative ? 'secondary' : 'outline'}
            aria-label="Toggle Yield to Native"
            onClick={() => void executeAction('presence.toggleYieldNative')}
            className="h-7 px-2"
          >
            <Radio className="size-3" />
          </Button>
        </div>

        <MiniQuickPresetMenu />

        <Button
          size="sm"
          variant="ghost"
          aria-label="Clear Presence"
          onClick={() => void executeAction('presence.clearActive')}
          className="h-7 px-2 text-muted-foreground hover:text-destructive"
        >
          <PowerOff className="size-3.5" strokeWidth={1.75} />
        </Button>
      </Toolbar>
    </div>
  );
}
