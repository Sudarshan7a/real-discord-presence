import { AlertTriangle, Lock, Minus, Plus, Users } from 'lucide-react';
import { containsRawIpv4 } from '@shared/activity-composer';
import type { ComposableActivityTemplate } from '@shared/pack-schema';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip';
import { useComposerDraftStore } from '@/features/composer/useComposerDraftStore';
import { cn } from '@/lib/utils';

interface SlotAndPartyControlsProps {
  activity: ComposableActivityTemplate;
  soloLocked: boolean;
  partySectionRef: React.RefObject<HTMLDivElement | null>;
}

export function SlotAndPartyControls({
  activity,
  soloLocked,
  partySectionRef,
}: SlotAndPartyControlsProps) {
  const slotOverrides = useComposerDraftStore((s) => s.slotOverrides);
  const partyCurrent = useComposerDraftStore((s) => s.partyCurrent);
  const partyMax = useComposerDraftStore((s) => s.partyMax);
  const setSlotValue = useComposerDraftStore((s) => s.setSlotValue);
  const setPartySize = useComposerDraftStore((s) => s.setPartySize);

  const customSlots = Object.entries(activity.slots).filter(
    ([, slot]) => slot.allowCustomInput
  );
  const activeSoloReasons = Object.values(slotOverrides).filter((val) =>
    activity.party?.soloRequiredOptions?.includes(val)
  );
  const hasParty = Boolean(activity.party);

  if (customSlots.length === 0 && !hasParty) return null;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card/50 p-3">
      {customSlots.length > 0 ? (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {customSlots.map(([slotId, slot]) => {
            const value = slotOverrides[slotId] ?? slot.defaultValue;
            const hasIpv4 = containsRawIpv4(value);
            return (
              <div key={slotId} className="flex flex-col gap-1">
                <label
                  htmlFor={`slot-input-${slotId}`}
                  className="text-[11px] font-medium text-muted-foreground"
                >
                  Custom {slot.label}
                </label>
                <Input
                  id={`slot-input-${slotId}`}
                  size="sm"
                  value={value}
                  onChange={(e) => setSlotValue(slotId, e.target.value)}
                  placeholder={slot.defaultValue}
                  aria-invalid={hasIpv4 || undefined}
                />
                {hasIpv4 ? (
                  <p className="flex items-center gap-1 text-[11px] text-warning">
                    <AlertTriangle className="size-3 shrink-0" strokeWidth={1.75} />
                    <span>Raw IPv4 address detected — avoid sharing server IPs publicly.</span>
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {hasParty ? (
        <div
          ref={partySectionRef}
          data-slot="party-controls"
          data-solo-locked={soloLocked ? 'true' : 'false'}
          className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5 first:border-t-0 first:pt-0"
        >
          <div className="flex items-center gap-2">
            <Users className="size-3.5 text-muted-foreground" strokeWidth={1.75} />
            <span className="text-xs font-medium text-foreground">Party Size</span>
            {soloLocked ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Badge
                      variant="outline"
                      size="sm"
                      data-slot="solo-locked-badge"
                      className="gap-1 border-warning/40 bg-warning/15 text-warning"
                    />
                  }
                >
                  <Lock className="size-2.5" strokeWidth={2} />
                  <span>Solo-Locked</span>
                </TooltipTrigger>
                <TooltipPopup>
                  Required solo by {activeSoloReasons.join(' / ') || 'ruleset'} — party size disabled
                </TooltipPopup>
              </Tooltip>
            ) : null}
          </div>

          <div
            className={cn(
              'flex items-center gap-2 transition-opacity',
              soloLocked && 'pointer-events-none opacity-45'
            )}
          >
            <div className="flex items-center gap-1 rounded-md border border-border bg-background px-1 py-0.5">
              <Button
                variant="ghost"
                size="icon-xs"
                disabled={soloLocked || partyCurrent <= 1}
                onClick={() => setPartySize(partyCurrent - 1)}
                aria-label="Decrease party size"
              >
                <Minus className="size-3" strokeWidth={1.75} />
              </Button>
              <span className="min-w-[3.25rem] text-center font-mono text-xs tabular-nums text-foreground">
                {soloLocked ? '1 / 1' : `${partyCurrent} / ${partyMax}`}
              </span>
              <Button
                variant="ghost"
                size="icon-xs"
                disabled={soloLocked || partyCurrent >= partyMax}
                onClick={() => setPartySize(partyCurrent + 1)}
                aria-label="Increase party size"
              >
                <Plus className="size-3" strokeWidth={1.75} />
              </Button>
            </div>

            <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <span>Max</span>
              <Input
                size="sm"
                type="number"
                min={1}
                max={64}
                disabled={soloLocked}
                value={String(partyMax)}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(parsed)) setPartySize(partyCurrent, parsed);
                }}
                className="w-14 text-center font-mono tabular-nums"
                aria-label="Max party size"
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
