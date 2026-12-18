import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { DragDropProvider, DragOverlay } from '@dnd-kit/react';
import { move } from '@dnd-kit/helpers';
import {
  Pause,
  Play,
  Plus,
  Repeat,
  Shuffle,
  SkipForward,
  Square,
  SlidersHorizontal,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { Toolbar, ToolbarGroup, ToolbarSeparator } from '@/components/ui/toolbar';
import { FlowConnector } from '@/features/flow/FlowConnector';
import { FlowStepNode, FlowStepPreviewCard } from '@/features/flow/FlowStepNode';
import { type FlowStepItem, useFlowStore } from '@/features/flow/flowTypes';
import { resolveActivePack } from '@/features/library/resolveActivePack';
import { usePresenceStore } from '@/store/usePresenceStore';
import { useShellStore } from '@/store/useShellStore';

export function FlowTimeline() {
  const selectedGameId = useShellStore((s) => s.selectedGameId);
  const setWorkspace = useShellStore((s) => s.setWorkspace);
  const packs = usePresenceStore((s) => s.packs);
  const activeGameId = usePresenceStore((s) => s.activePresence.gameId);

  const flowsByGame = useFlowStore((s) => s.flowsByGame);
  const runningFlowId = useFlowStore((s) => s.runningFlowId);
  const activeStepIndex = useFlowStore((s) => s.activeStepIndex);
  const isPaused = useFlowStore((s) => s.isPaused);
  const stepStartedAtMs = useFlowStore((s) => s.stepStartedAtMs);
  const nextTransitionAtMs = useFlowStore((s) => s.nextTransitionAtMs);
  const ensureFlowForPack = useFlowStore((s) => s.ensureFlowForPack);
  const updateFlow = useFlowStore((s) => s.updateFlow);
  const startFlow = useFlowStore((s) => s.startFlow);
  const togglePause = useFlowStore((s) => s.togglePause);
  const stopFlow = useFlowStore((s) => s.stopFlow);
  const advanceStep = useFlowStore((s) => s.advanceStep);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const games = usePresenceStore((s) => s.games);
  const { pack: activePack } = useMemo(
    () =>
      resolveActivePack({
        selectedGameId,
        activeGameId,
        packs,
        games,
      }),
    [activeGameId, games, packs, selectedGameId]
  );

  useEffect(() => {
    if (activePack) {
      ensureFlowForPack(activePack);
    }
  }, [activePack, ensureFlowForPack]);

  const flow = activePack ? flowsByGame[activePack.gameId] ?? null : null;
  const isThisFlowRunning = Boolean(flow && runningFlowId === flow.id);

  // Auto-advance timer when running and not paused
  useEffect(() => {
    if (!activePack || !isThisFlowRunning || isPaused || !nextTransitionAtMs) return;
    const delay = Math.max(250, nextTransitionAtMs - Date.now());
    const timer = window.setTimeout(() => {
      advanceStep(activePack);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [activePack, advanceStep, isPaused, isThisFlowRunning, nextTransitionAtMs]);

  if (!activePack || !flow) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-xs text-muted-foreground">
        Select a game to edit its Session Flow Timeline.
      </div>
    );
  }

  const draggedIndex = draggingId
    ? flow.steps.findIndex((s) => s.id === draggingId)
    : -1;
  const draggedStep = draggedIndex >= 0 ? flow.steps[draggedIndex] ?? null : null;

  const handleAddStep = () => {
    const firstAct = activePack.activities[0];
    if (!firstAct) return;
    updateFlow(activePack.gameId, (prev) => ({
      ...prev,
      steps: [
        ...prev.steps,
        {
          id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          activityId: firstAct.id,
          slotOverrides: {},
          baseMinutes: 20,
          jitterEnabled: true,
          autoStep: null,
        },
      ],
    }));
  };

  const handleMoveStep = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= flow.steps.length) return;
    updateFlow(activePack.gameId, (prev) => {
      const next = [...prev.steps];
      const [removed] = next.splice(index, 1);
      if (removed) next.splice(target, 0, removed);
      return { ...prev, steps: next };
    });
  };

  return (
    <div data-tour="flow-timeline" className="flex h-full min-h-0 flex-col">
      {/* Flow Transport Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            {activePack.title} · Flow Timeline
          </h2>
          <Badge variant="outline" size="sm" className="font-mono text-[10px] tabular-nums">
            {flow.steps.length} steps
          </Badge>
        </div>

        <Toolbar className="gap-1.5 border-0 bg-transparent p-0">
          <ToolbarGroup>
            {!isThisFlowRunning ? (
              <Button size="xs" variant="default" onClick={() => startFlow(activePack)}>
                <Play className="size-3" strokeWidth={1.75} />
                <span>Start Flow</span>
              </Button>
            ) : (
              <>
                <Button size="xs" variant="secondary" onClick={togglePause}>
                  {isPaused ? (
                    <Play className="size-3" strokeWidth={1.75} />
                  ) : (
                    <Pause className="size-3" strokeWidth={1.75} />
                  )}
                  <span>{isPaused ? 'Resume' : 'Pause'}</span>
                </Button>
                <Button size="xs" variant="outline" onClick={() => advanceStep(activePack)}>
                  <SkipForward className="size-3" strokeWidth={1.75} />
                  <span>Skip</span>
                </Button>
                <Button size="xs" variant="ghost" onClick={stopFlow}>
                  <Square className="size-3" strokeWidth={1.75} />
                  <span>Stop</span>
                </Button>
              </>
            )}
          </ToolbarGroup>

          <ToolbarSeparator />

          <label className="flex items-center gap-1.5 px-1.5 text-xs text-muted-foreground">
            <Repeat className="size-3" strokeWidth={1.75} />
            <span>Loop</span>
            <Switch
              checked={flow.loop}
              onCheckedChange={(loop) =>
                updateFlow(activePack.gameId, (prev) => ({ ...prev, loop }))
              }
            />
          </label>

          <label className="flex items-center gap-1.5 px-1.5 text-xs text-muted-foreground">
            <Shuffle className="size-3" strokeWidth={1.75} />
            <span>Jitter ±20%</span>
            <Switch
              checked={flow.humanJitter}
              onCheckedChange={(humanJitter) =>
                updateFlow(activePack.gameId, (prev) => ({ ...prev, humanJitter }))
              }
            />
          </label>

          <ToolbarSeparator />

          <Button size="xs" variant="outline" onClick={handleAddStep}>
            <Plus className="size-3" strokeWidth={1.75} />
            <span>Add Step</span>
          </Button>
          <Button size="xs" variant="ghost" onClick={() => setWorkspace('stage')}>
            <SlidersHorizontal className="size-3" strokeWidth={1.75} />
            <span>Stage</span>
          </Button>
        </Toolbar>
      </div>

      {/* Horizontal Sortable Timeline */}
      <ScrollArea className="min-h-0 flex-1">
        <div className="p-5">
          <DragDropProvider
            onDragStart={(event) => {
              const id = event.operation.source?.id;
              setDraggingId(id ? String(id) : null);
            }}
            onDragEnd={(event) => {
              setDraggingId(null);
              if (event.canceled) return;
              updateFlow(activePack.gameId, (prev) => ({
                ...prev,
                steps: move(prev.steps, event),
              }));
            }}
          >
            <div
              ref={trackRef}
              data-slot="flow-timeline-track"
              className="flex min-h-[190px] w-max items-stretch gap-1 rounded-xl border border-border/70 bg-card/30 p-4"
            >
              {flow.steps.map((step: FlowStepItem, idx: number) => (
                <Fragment key={step.id}>
                  <FlowStepNode
                    pack={activePack}
                    step={step}
                    index={idx}
                    totalSteps={flow.steps.length}
                    trackRef={trackRef}
                    isActiveStep={isThisFlowRunning && activeStepIndex === idx}
                    stepStartedAtMs={stepStartedAtMs}
                    nextTransitionAtMs={nextTransitionAtMs}
                    onUpdate={(patch) =>
                      updateFlow(activePack.gameId, (prev) => ({
                        ...prev,
                        steps: prev.steps.map((s) =>
                          s.id === step.id ? { ...s, ...patch } : s
                        ),
                      }))
                    }
                    onDuplicate={() =>
                      updateFlow(activePack.gameId, (prev) => {
                        const copy: FlowStepItem = {
                          ...step,
                          id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                          slotOverrides: { ...step.slotOverrides },
                        };
                        const next = [...prev.steps];
                        next.splice(idx + 1, 0, copy);
                        return { ...prev, steps: next };
                      })
                    }
                    onMove={(delta) => handleMoveStep(idx, delta)}
                    onDelete={() =>
                      updateFlow(activePack.gameId, (prev) => ({
                        ...prev,
                        steps: prev.steps.filter((s) => s.id !== step.id),
                      }))
                    }
                  />
                  {idx < flow.steps.length - 1 ? (
                    <FlowConnector
                      baseMinutes={step.baseMinutes}
                      jitterEnabled={flow.humanJitter && step.jitterEnabled}
                    />
                  ) : null}
                </Fragment>
              ))}
            </div>

            <DragOverlay>
              {draggedStep ? (
                <FlowStepPreviewCard
                  pack={activePack}
                  step={draggedStep}
                  index={draggedIndex}
                />
              ) : null}
            </DragOverlay>
          </DragDropProvider>
        </div>
      </ScrollArea>
    </div>
  );
}
