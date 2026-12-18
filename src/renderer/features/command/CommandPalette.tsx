import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { GitBranch, Sparkles } from 'lucide-react';
import { resolveGameIconUrl } from '@shared/bundled-icons';
import { executeAction, formatShortcutLabel } from '@/actions/actionRegistry';
import { Badge } from '@/components/ui/badge';
import {
  Command,
  CommandDialog,
  CommandDialogPopup,
  CommandEmpty,
  CommandFooter,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
} from '@/components/ui/command';
import { Kbd } from '@/components/ui/kbd';
import { toastManager } from '@/components/ui/toast';
import { CommandResultRow } from '@/features/command/CommandResultRow';
import { type PaletteScope, queryCommandPalette } from '@/features/command/searchIndex';
import { openGameInStage } from '@/features/library/gameActions';
import { getGameInitials, type ActivitySearchItem, type GameCatalogItem } from '@/features/library/types';
import { useResolvedGameIcon } from '@/hooks/useResolvedGameIcon';
import { usePresenceStore } from '@/store/usePresenceStore';
import { useShellStore } from '@/store/useShellStore';

const SCOPE_LABELS: Record<PaletteScope, string | null> = {
  all: null,
  actions: 'Actions',
  live: 'Live Games',
  'current-game': 'Current Game',
};

function PaletteGameIcon({ item }: { item: GameCatalogItem }) {
  const { iconUrl: resolvedIconUrl, reportError } = useResolvedGameIcon(
    item.id,
    item.clientId,
    item.iconUrl
  );
  const iconUrl = resolvedIconUrl ?? resolveGameIconUrl(item.id, item.clientId, item.iconUrl);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [iconUrl]);

  if (iconUrl && !failed) {
    return (
      <img
        src={iconUrl}
        alt=""
        referrerPolicy="no-referrer"
        draggable={false}
        onError={() => {
          setFailed(true);
          reportError();
        }}
        className="size-4 rounded-xs object-cover"
      />
    );
  }
  return <span className="font-mono text-[10px] font-semibold">{getGameInitials(item.title)}</span>;
}

export function CommandPalette() {
  const open = useShellStore((s) => s.isCommandPaletteOpen);
  const setOpen = useShellStore((s) => s.setCommandPaletteOpen);
  const selectedGameId = useShellStore((s) => s.selectedGameId);
  const activeGameId = usePresenceStore((s) => s.activePresence.gameId);
  const games = usePresenceStore((s) => s.games);
  const packs = usePresenceStore((s) => s.packs);
  const packsVersion = usePresenceStore((s) => s.packsVersion);

  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const shiftPressedRef = useRef(false);

  const result = useMemo(
    () =>
      queryCommandPalette(deferredQuery, {
        activeGameId,
        selectedGameId,
      }),
    [deferredQuery, activeGameId, selectedGameId, games, packs, packsVersion]
  );

  const scopeBadge = SCOPE_LABELS[result.scope];

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setQuery('');
  };

  const handleRunGame = async (item: GameCatalogItem, fastApply: boolean) => {
    handleOpenChange(false);
    await openGameInStage(item, fastApply);
  };

  const handleRunActivity = async (act: ActivitySearchItem, fastApply: boolean) => {
    handleOpenChange(false);
    const api = window.presenceApi;
    if (api) {
      const saved = await api.selectPackIntoLibrary(act.gameId);
      useShellStore.getState().selectGame(saved.id);
      const snap = await api.setManualActivity(act.activityId, act.slots, fastApply);
      usePresenceStore.getState().applyArbitratorSnapshot(snap);
      if (fastApply) {
        toastManager.add({
          id: 'presence-applied',
          type: 'success',
          title: `${act.gameTitle} · ${act.activityLabel}`,
          description: 'Activity pushed directly to Discord IPC.',
        });
      }
    } else {
      useShellStore.getState().selectGame(act.gameId);
    }
    useShellStore.getState().setWorkspace('stage');
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    shiftPressedRef.current = e.shiftKey;
    if (e.key === 'Backspace' && scopeBadge && result.cleanQuery === '') {
      e.preventDefault();
      setQuery('');
    }
  };

  return (
    <CommandDialog open={open} onOpenChange={handleOpenChange}>
      <CommandDialogPopup className="max-w-[600px]">
        <Command filter={null} value={query} onValueChange={setQuery}>
          <div className="flex items-center gap-2 border-b border-border pr-3">
            <div className="min-w-0 flex-1">
              <CommandInput
                placeholder="Search 19,000+ games, activities (genshin dire), > actions, @ live, / current..."
                onKeyDown={handleInputKeyDown}
              />
            </div>
            {scopeBadge ? (
              <Badge variant="outline" size="sm" className="shrink-0 font-mono text-[10px]">
                {scopeBadge}
              </Badge>
            ) : null}
          </div>

          <CommandPanel>
            <CommandList className="max-h-[380px]">
              {result.isEmptyQuery ? (
                <>
                  {result.zeroStateGames.length > 0 ? (
                    <CommandGroup>
                      <CommandGroupLabel>Recent &amp; Pinned Games</CommandGroupLabel>
                      {result.zeroStateGames.map((item) => (
                        <CommandItem
                          key={item.id}
                          value={item.id}
                          onClick={() => void handleRunGame(item, shiftPressedRef.current)}
                        >
                          <CommandResultRow
                            icon={<PaletteGameIcon item={item} />}
                            titleFallback={item.title}
                            subtitle={item.genreArchetype}
                            clusterBadge={item.clusterBadge}
                          />
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  ) : null}

                  <CommandGroup>
                    <CommandGroupLabel>Quick Presence Actions</CommandGroupLabel>
                    {result.zeroStateActions.map((action) => {
                      const Icon = action.icon;
                      return (
                        <CommandItem
                          key={action.id}
                          value={action.id}
                          onClick={() => {
                            handleOpenChange(false);
                            void executeAction(action.id);
                          }}
                        >
                          <CommandResultRow
                            icon={<Icon className="size-3.5" strokeWidth={1.75} />}
                            titleFallback={action.label}
                            shortcut={formatShortcutLabel(action.shortcut)}
                          />
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>

                  {result.zeroStateFlows.length > 0 ? (
                    <CommandGroup>
                      <CommandGroupLabel>Saved Session Flows</CommandGroupLabel>
                      {result.zeroStateFlows.map((flow) => (
                        <CommandItem
                          key={flow.id}
                          value={flow.id}
                          onClick={() => {
                            handleOpenChange(false);
                            useShellStore.getState().selectGame(flow.gameId);
                            useShellStore.getState().setWorkspace('flows');
                          }}
                        >
                          <CommandResultRow
                            icon={<GitBranch className="size-3.5" strokeWidth={1.75} />}
                            titleFallback={flow.flowName}
                            subtitle={`${flow.gameTitle} · ${flow.stepCount} steps`}
                            badgeText="Flow"
                          />
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  ) : null}
                </>
              ) : (
                <>
                  {result.actions && result.actions.length > 0 ? (
                    <CommandGroup>
                      <CommandGroupLabel>Actions</CommandGroupLabel>
                      {result.actions.map((hit) => {
                        const action = hit.obj.action;
                        const Icon = action.icon;
                        return (
                          <CommandItem
                            key={action.id}
                            value={action.id}
                            onClick={() => {
                              handleOpenChange(false);
                              void executeAction(action.id);
                            }}
                          >
                            <CommandResultRow
                              icon={<Icon className="size-3.5" strokeWidth={1.75} />}
                              titleResult={hit[0]}
                              titleFallback={action.label}
                              subtitle={action.category}
                              shortcut={formatShortcutLabel(action.shortcut)}
                            />
                          </CommandItem>
                        );
                      })}
                    </CommandGroup>
                  ) : null}

                  {result.activities && result.activities.length > 0 ? (
                    <CommandGroup>
                      <CommandGroupLabel>Activities &amp; Presets</CommandGroupLabel>
                      {result.activities.map((hit) => (
                        <CommandItem
                          key={hit.obj.id}
                          value={hit.obj.id}
                          onClick={() => void handleRunActivity(hit.obj, shiftPressedRef.current)}
                        >
                          <CommandResultRow
                            icon={<Sparkles className="size-3.5" strokeWidth={1.75} />}
                            titleResult={hit[0]}
                            titleFallback={hit.obj.activityLabel}
                            subtitle={hit.obj.gameTitle}
                            clusterBadge={hit.obj.clusterBadge}
                            badgeText={hit.obj.pillars[0]}
                          />
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  ) : null}

                  {result.games && result.games.length > 0 ? (
                    <CommandGroup>
                      <CommandGroupLabel>Games</CommandGroupLabel>
                      {result.games.map((hit) => {
                        const matchedOnTitle = (hit[0]?.indexes.length ?? 0) > 0;
                        const matchedAlias = !matchedOnTitle && hit.obj.aliases[0] ? hit.obj.aliases[0] : null;
                        return (
                          <CommandItem
                            key={hit.obj.id}
                            value={hit.obj.id}
                            onClick={() => void handleRunGame(hit.obj, shiftPressedRef.current)}
                          >
                            <CommandResultRow
                              icon={<PaletteGameIcon item={hit.obj} />}
                              titleResult={hit[0]}
                              titleFallback={hit.obj.title}
                              subtitle={hit.obj.genreArchetype}
                              matchedAlias={matchedAlias}
                              clusterBadge={hit.obj.clusterBadge}
                            />
                          </CommandItem>
                        );
                      })}
                    </CommandGroup>
                  ) : null}

                  {!result.actions?.length && !result.activities?.length && !result.games?.length ? (
                    <CommandEmpty>No matching games, activities, or actions.</CommandEmpty>
                  ) : null}
                </>
              )}
            </CommandList>
          </CommandPanel>

          <CommandFooter>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="flex items-center gap-1"><Kbd>↵</Kbd> Open</span>
              <span className="flex items-center gap-1"><Kbd>⇧↵</Kbd> Apply Now</span>
              <span className="flex items-center gap-1"><Kbd>&gt;</Kbd> Actions</span>
              <span className="flex items-center gap-1"><Kbd>@</Kbd> Live</span>
            </div>
            <span className="font-mono text-[11px] tabular-nums">
              {result.elapsedMs.toFixed(1)}ms · {result.totalIndexedGames.toLocaleString()} indexed
            </span>
          </CommandFooter>
        </Command>
      </CommandDialogPopup>
    </CommandDialog>
  );
}
