import { LayoutGroup, motion } from 'motion/react';
import { Lock } from 'lucide-react';
import type { ComposableActivityTemplate } from '@shared/pack-schema';
import { anchoredToastManager } from '@/components/ui/toast';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup } from '@/components/ui/toggle-group';
import { useComposerDraftStore } from '@/features/composer/useComposerDraftStore';
import { SPRING_MICRO } from '@/lib/motion';

interface ModifierPillGroupProps {
  activity: ComposableActivityTemplate;
  partySectionRef: React.RefObject<HTMLDivElement | null>;
}

export function ModifierPillGroup({
  activity,
  partySectionRef,
}: ModifierPillGroupProps) {
  const slotOverrides = useComposerDraftStore((s) => s.slotOverrides);
  const partyCurrent = useComposerDraftStore((s) => s.partyCurrent);
  const setSlotValue = useComposerDraftStore((s) => s.setSlotValue);

  const slotEntries = Object.entries(activity.slots);
  if (slotEntries.length === 0) return null;

  const soloOptions = new Set(activity.party?.soloRequiredOptions ?? []);

  const handleSelectOption = (slotId: string, nextValue: string) => {
    const prevSolo = Object.values(slotOverrides).some((v) => soloOptions.has(v));
    setSlotValue(slotId, nextValue);
    const willBeSolo = soloOptions.has(nextValue);

    if (!prevSolo && willBeSolo && partyCurrent > 1) {
      anchoredToastManager.add({
        title: 'Solo-Locked',
        description: `Required solo by ${nextValue} ruleset — party size disabled.`,
        type: 'warning',
        timeout: 3200,
        positionerProps: {
          anchor: partySectionRef.current ?? undefined,
          side: 'top',
        },
      });
    }
  };

  return (
    <LayoutGroup id={`modifiers-${activity.id}`}>
      <div className="flex flex-col gap-3">
        {slotEntries.map(([slotId, slot]) => {
          const activeVal = slotOverrides[slotId] ?? slot.defaultValue;
          return (
            <motion.div
              key={slotId}
              layout
              transition={SPRING_MICRO}
              className="flex flex-col gap-1.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  {slot.label}
                </span>
              </div>

              <ToggleGroup
                value={[activeVal]}
                onValueChange={(nextValues) => {
                  const chosen = nextValues[0];
                  if (chosen) handleSelectOption(slotId, chosen);
                }}
                size="sm"
                className="flex flex-wrap gap-1.5"
              >
                {slot.options.map((option) => {
                  const isSoloOption = soloOptions.has(option);
                  const isPressed = activeVal === option;
                  return (
                    <Toggle
                      key={option}
                      value={option}
                      aria-label={`${slot.label}: ${option}`}
                      className="h-7 gap-1 rounded-full border border-border bg-card px-2.5 text-xs font-medium transition-transform active:scale-[0.98] data-[pressed]:border-primary/70 data-[pressed]:bg-primary/15 data-[pressed]:text-foreground"
                    >
                      {isSoloOption ? (
                        <Lock
                          className={
                            isPressed
                              ? 'size-3 text-warning'
                              : 'size-3 text-muted-foreground'
                          }
                          strokeWidth={1.75}
                        />
                      ) : null}
                      <span>{option}</span>
                    </Toggle>
                  );
                })}
              </ToggleGroup>
            </motion.div>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
