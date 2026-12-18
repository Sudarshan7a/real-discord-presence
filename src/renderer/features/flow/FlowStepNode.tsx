import { memo, useEffect, useRef, useState } from 'react';
import { useSortable } from '@dnd-kit/react/sortable';
import { RestrictToHorizontalAxis } from '@dnd-kit/abstract/modifiers';
import { RestrictToElement } from '@dnd-kit/dom/modifiers';
import {
  Copy,
  GripVertical,
  MoreHorizontal,
  MoveLeft,
  MoveRight,
  Pencil,
  Trash2,
} from 'lucide-react';
import { composeActivity } from '@shared/activity-composer';
import type { GameActivityPack, SocialValuePillar } from '@shared/pack-schema';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from '@/components/ui/menu';
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip';
import type { FlowStepItem } from '@/features/flow/flowTypes';
import { FlowStepEditorPopover } from '@/features/flow/FlowStepEditorPopover';
import { formatDurationHms } from '@/features/preview/ElapsedTimer';
import { cn } from '@/lib/utils';

const PILLAR_DOT: Record<SocialValuePillar, string> = {
  Flex: 'bg-pillar-flex',
  LFG: 'bg-pillar-lfg',
  Discovery: 'bg-pillar-discovery',
  Drama: 'bg-pillar-drama',
  Vibe: 'bg-pillar-vibe',
};

interface FlowStepNodeProps {
  pack: GameActivityPack;
  step: FlowStepItem;
  index: number;
  totalSteps: number;
  trackRef: React.RefObject<HTMLDivElement | null>;
  isActiveStep: boolean;
  stepStartedAtMs: number | null;
  nextTransitionAtMs: number | null;
  onUpdate: (patch: Partial<FlowStepItem>) => void;
  onDuplicate: () => void;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
}

export function FlowStepPreviewCard({
  pack,
  step,
  index,
}: {
  pack: GameActivityPack;
  step: FlowStepItem;
  index: number;
}) {
  const composed = composeActivity({
    pack,
    activityId: step.activityId,
    slotOverrides: step.slotOverrides,
  });
  const pillar = composed.activity.socialPillars[0] ?? 'Vibe';

  return (
    <div className="w-[228px] shrink-0 rounded-lg border border-primary/70 bg-card p-3 shadow-modal">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <GripVertical className="size-3.5 text-muted-foreground" strokeWidth={1.75} />
          <span className="font-mono text-[11px] font-semibold tabular-nums text-muted-foreground">
            {String(index + 1).padStart(2, '0')}
          </span>
          <span className={cn('size-2 rounded-full', PILLAR_DOT[pillar])} />
        </div>
        <Badge variant="outline" size="sm" className="font-mono text-[10px] tabular-nums">
          {step.baseMinutes}m
        </Badge>
      </div>
      <div className="mt-2 truncate text-[13px] font-medium text-foreground">
        {composed.activity.label}
      </div>
      <div className="mt-0.5 truncate text-xs text-muted-foreground">
        {composed.payload.details ?? composed.payload.state ?? pack.title}
      </div>
    </div>
  );
}

export const FlowStepNode = memo(function FlowStepNode({
  pack,
  step,
  index,
  totalSteps,
  trackRef,
  isActiveStep,
  stepStartedAtMs,
  nextTransitionAtMs,
  onUpdate,
  onDuplicate,
  onMove,
  onDelete,
}: FlowStepNodeProps) {
  const handleRef = useRef<HTMLButtonElement | null>(null);
  const { ref, isDragSource } = useSortable({
    id: step.id,
    index,
    handle: handleRef,
    modifiers: [
      RestrictToHorizontalAxis,
      RestrictToElement.configure({ element: () => trackRef.current }),
    ],
  });

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!isActiveStep || !nextTransitionAtMs) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [isActiveStep, nextTransitionAtMs]);

  const composed = composeActivity({
    pack,
    activityId: step.activityId,
    slotOverrides: step.slotOverrides,
  });
  const pillar = composed.activity.socialPillars[0] ?? 'Vibe';
  const minM = Math.max(1, Math.round(step.baseMinutes * 0.8));
  const maxM = Math.max(1, Math.round(step.baseMinutes * 1.2));

  let progress = 0;
  let remainingText = '';
  if (isActiveStep && stepStartedAtMs && nextTransitionAtMs && nextTransitionAtMs > stepStartedAtMs) {
    const total = nextTransitionAtMs - stepStartedAtMs;
    const elapsed = Math.max(0, Math.min(total, nowMs - stepStartedAtMs));
    progress = elapsed / total;
    const remSec = Math.max(0, Math.ceil((nextTransitionAtMs - nowMs) / 1000));
    remainingText = `Next step in ${formatDurationHms(remSec)}`;
  }

  return (
    <div
      ref={ref}
      data-slot="flow-step-node"
      className={cn(
        'relative flex w-[228px] shrink-0 flex-col gap-2 overflow-hidden rounded-lg border p-3 transition-colors',
        isDragSource
          ? 'border-dashed border-primary/50 bg-primary/5 opacity-45'
          : isActiveStep
            ? 'border-primary bg-card shadow-xs'
            : 'border-border bg-card'
      )}
    >
      {/* Top Row */}
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5">
          <button
            ref={handleRef}
            type="button"
            aria-label={`Drag step ${index + 1}`}
            className="flex size-5 cursor-grab items-center justify-center rounded-sm text-muted-foreground hover:bg-accent active:cursor-grabbing"
          >
            <GripVertical className="size-3.5" strokeWidth={1.75} />
          </button>
          <span className="font-mono text-[11px] font-semibold tabular-nums text-muted-foreground">
            {String(index + 1).padStart(2, '0')}
          </span>
          <span className={cn('size-2 rounded-full', PILLAR_DOT[pillar])} />
        </div>

        <div className="flex items-center gap-0.5">
          <FlowStepEditorPopover
            pack={pack}
            step={step}
            onSave={onUpdate}
            trigger={
              <Button size="icon-xs" variant="ghost" aria-label="Edit step">
                <Pencil className="size-3 text-muted-foreground" strokeWidth={1.75} />
              </Button>
            }
          />

          <Menu>
            <MenuTrigger
              render={<Button size="icon-xs" variant="ghost" aria-label="Step actions" />}
            >
              <MoreHorizontal className="size-3.5 text-muted-foreground" strokeWidth={1.75} />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={onDuplicate}>
                <Copy className="size-3.5" strokeWidth={1.75} />
                <span>Duplicate</span>
              </MenuItem>
              <MenuItem disabled={index === 0} onClick={() => onMove(-1)}>
                <MoveLeft className="size-3.5" strokeWidth={1.75} />
                <span>Move Left</span>
              </MenuItem>
              <MenuItem disabled={index >= totalSteps - 1} onClick={() => onMove(1)}>
                <MoveRight className="size-3.5" strokeWidth={1.75} />
                <span>Move Right</span>
              </MenuItem>
              <MenuSeparator />
              <MenuItem disabled={totalSteps <= 1} onClick={onDelete}>
                <Trash2 className="size-3.5 text-destructive" strokeWidth={1.75} />
                <span>Delete</span>
              </MenuItem>
            </MenuPopup>
          </Menu>
        </div>
      </div>

      {/* Body */}
      <div className="min-w-0">
        <div className="truncate text-[13px] font-medium text-foreground">
          {composed.activity.label}
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {composed.payload.details ?? 'Ready'}
        </div>
        {composed.payload.state ? (
          <div className="truncate text-[11px] text-muted-foreground/80">
            {composed.payload.state}
          </div>
        ) : null}
      </div>

      {/* Timing & autoStep Footer */}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-1 pt-1">
        <Tooltip>
          <TooltipTrigger
            render={
              <Badge variant="outline" size="sm" className="font-mono text-[10px] tabular-nums" />
            }
          >
            {step.baseMinutes}m{step.jitterEnabled ? ' ±20%' : ''}
          </TooltipTrigger>
          <TooltipPopup>
            {step.jitterEnabled
              ? `Actual transition randomized between ${minM}m – ${maxM}m`
              : `Fixed ${step.baseMinutes}m duration`}
          </TooltipPopup>
        </Tooltip>

        {step.autoStep ? (
          <Badge variant="info" size="sm" className="font-mono text-[10px]">
            autoStep: {step.autoStep.delta >= 0 ? `+${step.autoStep.delta}` : step.autoStep.delta}
          </Badge>
        ) : null}
      </div>

      {isActiveStep ? (
        <>
          <div className="font-mono text-[10px] tabular-nums text-primary">
            {remainingText}
          </div>
          <div
            className="absolute right-0 bottom-0 left-0 h-0.5 origin-left bg-primary"
            style={{ transform: `scaleX(${progress})` }}
          />
        </>
      ) : null}
    </div>
  );
});
