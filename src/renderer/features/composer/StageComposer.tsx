import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Compass, Play, Plus, X } from 'lucide-react';
import type { ComposableActivityTemplate } from '@shared/pack-schema';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsList, TabsTab } from '@/components/ui/tabs';
import { toastManager } from '@/components/ui/toast';
import { ActivityCard } from '@/features/composer/ActivityCard';
import { AdvancedPresenceDrawer } from '@/features/composer/AdvancedPresenceDrawer';
import { ModifierPillGroup } from '@/features/composer/ModifierPillGroup';
import { SlotAndPartyControls } from '@/features/composer/SlotAndPartyControls';
import { StageHeader } from '@/features/composer/StageHeader';
import { StubHistoryControls } from '@/components/stub-history-controls';
import {
  buildComposedDraft,
  useComposerDraftStore,
} from '@/features/composer/useComposerDraftStore';
import { addStepFromComposer } from '@/features/flow/flowTypes';
import { cn } from '@/lib/utils';
import { resolveActivePack } from '@/features/library/resolveActivePack';
import { usePresenceStore } from '@/store/usePresenceStore';
import { useShellStore } from '@/store/useShellStore';

const CATEGORY_LABELS: Record<ComposableActivityTemplate['category'], string> = {
  endgame: 'Endgame',
  story: 'Story & Quests',
  farming: 'Farming & Domains',
  multiplayer: 'Co-op & PvP',
  social: 'Chill / AFK',
};

export function StageComposer() {
  const selectedGameId = useShellStore((s) => s.selectedGameId);
  const hasDismissedWelcomeBanner = useShellStore((s) => s.hasDismissedWelcomeBanner);
  const dismissWelcomeBanner = useShellStore((s) => s.dismissWelcomeBanner);
  const startTour = useShellStore((s) => s.startTour);
  const setWorkspace = useShellStore((s) => s.setWorkspace);

  const packs = usePresenceStore((s) => s.packs);
  const games = usePresenceStore((s) => s.games);
  const ipcStatus = usePresenceStore((s) => s.ipcStatus);
  const activePresence = usePresenceStore((s) => s.activePresence);

  const draft = useComposerDraftStore();
  const partySectionRef = useRef<HTMLDivElement | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [coalesceSec, setCoalesceSec] = useState(0);

  const { pack: activePack, savedGame } = useMemo(
    () =>
      resolveActivePack({
        selectedGameId,
        activeGameId: activePresence.gameId,
        packs,
        games,
      }),
    [activePresence.gameId, games, packs, selectedGameId]
  );

  useEffect(() => {
    if (activePack) {
      useComposerDraftStore.getState().loadFromPack(activePack);
      setActiveCategory('all');
    }
  }, [activePack?.gameId]);

  useEffect(() => {
    if (!ipcStatus.coalescingUntilMs || ipcStatus.coalescingUntilMs <= Date.now()) {
      setCoalesceSec(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, ((ipcStatus.coalescingUntilMs ?? 0) - Date.now()) / 1000);
      setCoalesceSec(rem);
    };
    tick();
    const timer = window.setInterval(tick, 200);
    return () => window.clearInterval(timer);
  }, [ipcStatus.coalescingUntilMs]);

  const categories = useMemo(() => {
    if (!activePack) return [];
    return Array.from(new Set(activePack.activities.map((a) => a.category)));
  }, [activePack]);

  if (!activePack) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-xs text-muted-foreground">
        Select a game from the sidebar or press Ctrl+K to begin composing presence.
      </div>
    );
  }

  const visibleActivities =
    activeCategory === 'all'
      ? activePack.activities
      : activePack.activities.filter((a) => a.category === activeCategory);

  const composed = buildComposedDraft(
    activePack,
    draft,
    Date.now(),
    activePresence.sessionStartedAtMs,
    activePresence.activityStartedAtMs
  );

  const detailsLen = composed.payload.details?.length ?? 0;
  const stateLen = composed.payload.state?.length ?? 0;
  const isPinned = Boolean(savedGame?.pinned);

  const handleApplyPresence = async () => {
    const api = window.presenceApi;
    if (!api) return;
    const saved = await api.selectPackIntoLibrary(activePack.gameId);
    const store = usePresenceStore.getState();
    const exists = store.games.some((g) => g.id === saved.id);
    store.setGames(
      exists ? store.games.map((g) => (g.id === saved.id ? saved : g)) : [saved, ...store.games]
    );
    useShellStore.getState().selectGame(saved.id);
    const snap = await api.setManualActivity(
      composed.activity.id,
      draft.slotOverrides,
      true,
      {
        statusDisplayType: draft.statusDisplayType,
        detailsUrl: draft.detailsUrl,
        stateUrl: draft.stateUrl,
        largeImageOverride: draft.largeImageOverride,
        largeUrl: draft.largeUrl,
        smallImageOverride: draft.smallImageOverride,
        smallUrl: draft.smallUrl,
        partySize: [draft.partyCurrent, draft.partyMax],
        buttons: draft.buttons,
        timerMode: draft.timerMode,
        countdownSeconds: draft.countdownMinutes * 60,
        resetActivityTimer: draft.resetActivityTimerOnApply,
      }
    );
    usePresenceStore.getState().applyArbitratorSnapshot(snap);
    draft.markApplied(composed.signature);
    toastManager.add({
      id: 'presence-applied',
      type: 'success',
      title: `${activePack.title} · ${composed.activity.label}`,
      description: 'Presence pushed to Discord IPC.',
    });
  };

  const handleAddToFlow = () => {
    addStepFromComposer(activePack, composed.activity, draft.slotOverrides);
    toastManager.add({
      type: 'info',
      title: 'Added to Session Flow',
      description: `${composed.activity.label} appended to ${activePack.title} timeline.`,
    });
  };

  const handleTogglePin = async () => {
    if (!window.presenceApi || !savedGame) return;
    await window.presenceApi.updateGame(savedGame.id, { pinned: !savedGame.pinned });
  };

  return (
    <div data-tour="stage" className="flex h-full min-h-0 flex-col">
      {!hasDismissedWelcomeBanner ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-primary/25 bg-primary/10 px-5 py-2 text-xs">
          <div className="flex items-center gap-2 text-foreground">
            <Compass className="size-3.5 shrink-0 text-primary" strokeWidth={1.75} />
            <span>
              <strong>New to Presence Studio?</strong> Take a step-by-step tour of colored dots, The Bridge, Flow Timeline &amp; Advanced RPC.
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button size="xs" variant="default" onClick={() => startTour(0)}>
              Start Guided Tour
            </Button>
            <Button size="xs" variant="outline" onClick={() => setWorkspace('learn')}>
              <BookOpen className="size-3" strokeWidth={1.75} />
              <span>Open Learn</span>
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Dismiss welcome banner"
              onClick={dismissWelcomeBanner}
            >
              <X className="size-3" strokeWidth={1.75} />
            </Button>
          </div>
        </div>
      ) : null}

      <StageHeader
        pack={activePack}
        iconUrl={savedGame?.iconUrl ?? null}
        isPinned={isPinned}
        canPin={Boolean(savedGame)}
        onTogglePin={() => void handleTogglePin()}
      />

      {/* Main Scrollable Stage */}
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-4 px-5 py-4">
          <Tabs value={activeCategory} onValueChange={setActiveCategory}>
            <TabsList variant="underline">
              <TabsTab value="all">All ({activePack.activities.length})</TabsTab>
              {categories.map((cat) => (
                <TabsTab key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </TabsTab>
              ))}
            </TabsList>
          </Tabs>

          <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-2">
            {visibleActivities.map((act) => (
              <ActivityCard
                key={act.id}
                pack={activePack}
                activity={act}
                isSelected={composed.activity.id === act.id}
                onSelect={(id) => draft.selectActivity(activePack, id)}
              />
            ))}
          </div>

          <ModifierPillGroup
            activity={composed.activity}
            partySectionRef={partySectionRef}
          />

          <SlotAndPartyControls
            activity={composed.activity}
            soloLocked={composed.soloLocked}
            partySectionRef={partySectionRef}
          />

          <StubHistoryControls appId={activePack.discordAppId} />

          <AdvancedPresenceDrawer />
        </div>
      </ScrollArea>

      {/* Sticky Bottom Apply Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-sidebar/95 px-5 py-2.5 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            size="sm"
            className={cn(
              'font-mono text-[10px] tabular-nums',
              detailsLen >= 115 && 'border-warning/50 text-warning'
            )}
          >
            details {detailsLen}/128
          </Badge>
          <Badge
            variant="outline"
            size="sm"
            className={cn(
              'font-mono text-[10px] tabular-nums',
              stateLen >= 115 && 'border-warning/50 text-warning'
            )}
          >
            state {stateLen}/128
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={handleAddToFlow}>
            <Plus className="size-3.5" strokeWidth={1.75} />
            <span>Add to Flow</span>
          </Button>
          <Button size="sm" variant="default" onClick={() => void handleApplyPresence()}>
            <Play className="size-3.5" strokeWidth={1.75} />
            <span>
              {coalesceSec > 0
                ? `Queued · ${coalesceSec.toFixed(1)}s`
                : 'Apply Presence'}
            </span>
            <Kbd className="ml-1 hidden sm:inline-flex">Ctrl ↵</Kbd>
          </Button>
        </div>
      </div>
    </div>
  );
}
