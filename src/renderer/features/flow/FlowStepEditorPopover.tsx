import { useState } from 'react';
import type { GameActivityPack } from '@shared/pack-schema';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverPopup, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import type { FlowStepItem } from '@/features/flow/flowTypes';

interface FlowStepEditorPopoverProps {
  pack: GameActivityPack;
  step: FlowStepItem;
  onSave: (patch: Partial<FlowStepItem>) => void;
  trigger: React.ReactElement;
}

export function FlowStepEditorPopover({
  pack,
  step,
  onSave,
  trigger,
}: FlowStepEditorPopoverProps) {
  const [open, setOpen] = useState(false);
  const [activityId, setActivityId] = useState(step.activityId);
  const [baseMinutes, setBaseMinutes] = useState(step.baseMinutes);
  const [jitterEnabled, setJitterEnabled] = useState(step.jitterEnabled);
  const [autoSlotId, setAutoSlotId] = useState(step.autoStep?.slotId ?? '');
  const [autoDelta, setAutoDelta] = useState(step.autoStep?.delta ?? 1);

  const selectedAct = pack.activities.find((a) => a.id === activityId) ?? pack.activities[0];
  const slotKeys = selectedAct ? Object.keys(selectedAct.slots) : [];

  const handleApply = () => {
    onSave({
      activityId,
      baseMinutes: Math.max(1, Math.min(360, baseMinutes)),
      jitterEnabled,
      autoStep: autoSlotId.trim()
        ? { slotId: autoSlotId.trim(), delta: autoDelta || 1 }
        : null,
    });
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger} />
      <PopoverPopup className="w-72 p-3">
        <div className="flex flex-col gap-3">
          <div className="text-xs font-semibold text-foreground">Edit Flow Step</div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-muted-foreground">Activity</label>
            <select
              value={activityId}
              onChange={(e) => setActivityId(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
            >
              {pack.activities.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-muted-foreground">
                Base Minutes
              </label>
              <Input
                size="sm"
                type="number"
                min={1}
                max={360}
                value={String(baseMinutes)}
                onChange={(e) => {
                  const n = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(n)) setBaseMinutes(n);
                }}
                className="w-20 font-mono tabular-nums"
              />
            </div>

            <label className="mt-4 flex items-center gap-2 text-xs text-foreground">
              <span>±20% Jitter</span>
              <Switch checked={jitterEnabled} onCheckedChange={setJitterEnabled} />
            </label>
          </div>

          <div className="flex flex-col gap-1.5 border-t border-border pt-2">
            <label className="text-[11px] font-medium text-muted-foreground">
              autoStep Counter (optional)
            </label>
            <div className="flex items-center gap-2">
              <select
                value={autoSlotId}
                onChange={(e) => setAutoSlotId(e.target.value)}
                className="h-7 flex-1 rounded-md border border-input bg-background px-2 text-xs text-foreground"
              >
                <option value="">None</option>
                {slotKeys.map((k) => (
                  <option key={k} value={k}>
                    {`{{${k}}}`}
                  </option>
                ))}
              </select>
              <Input
                size="sm"
                type="number"
                value={String(autoDelta)}
                onChange={(e) => setAutoDelta(Number.parseInt(e.target.value, 10) || 1)}
                className="w-16 font-mono tabular-nums"
                disabled={!autoSlotId}
              />
            </div>
          </div>

          <div className="flex justify-end gap-1.5 pt-1">
            <Button size="xs" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="xs" variant="default" onClick={handleApply}>
              Save Step
            </Button>
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
