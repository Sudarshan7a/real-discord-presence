import { memo } from 'react';
import { Check, Lock } from 'lucide-react';
import { composeActivity } from '@shared/activity-composer';
import type {
  ComposableActivityTemplate,
  GameActivityPack,
  SocialValuePillar,
} from '@shared/pack-schema';
import { cn } from '@/lib/utils';

interface ActivityCardProps {
  pack: GameActivityPack;
  activity: ComposableActivityTemplate;
  isSelected: boolean;
  onSelect: (activityId: string) => void;
}

const PILLAR_STYLE: Record<SocialValuePillar, string> = {
  Flex: 'bg-pillar-flex/12 text-pillar-flex border-pillar-flex/28',
  LFG: 'bg-pillar-lfg/12 text-pillar-lfg border-pillar-lfg/28',
  Discovery: 'bg-pillar-discovery/12 text-pillar-discovery border-pillar-discovery/28',
  Drama: 'bg-pillar-drama/12 text-pillar-drama border-pillar-drama/28',
  Vibe: 'bg-pillar-vibe/12 text-pillar-vibe border-pillar-vibe/28',
};

export const ActivityCard = memo(function ActivityCard({
  pack,
  activity,
  isSelected,
  onSelect,
}: ActivityCardProps) {
  const preview = composeActivity({
    pack,
    activityId: activity.id,
  });
  const primaryPillar = activity.socialPillars[0] ?? 'Vibe';
  const hasSoloRule = (activity.party?.soloRequiredOptions?.length ?? 0) > 0;
  const snippet = [preview.payload.details, preview.payload.state].filter(Boolean).join(' · ');

  return (
    <button
      type="button"
      onClick={() => onSelect(activity.id)}
      data-slot="activity-card"
      data-selected={isSelected ? 'true' : 'false'}
      className={cn(
        'group flex w-full flex-col gap-1.5 rounded-lg border p-3 text-left transition-colors active:scale-[0.99]',
        isSelected
          ? 'border-primary/70 bg-primary/10 shadow-xs'
          : 'border-border bg-card hover:border-ring/50 hover:bg-accent/50'
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[13px] font-medium text-foreground">
            {activity.label}
          </span>
          {hasSoloRule ? (
            <Lock className="size-3 shrink-0 text-muted-foreground" strokeWidth={1.75} />
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className={cn(
              'inline-flex items-center rounded-sm border px-1.5 py-0.5 text-[10px] font-medium leading-none',
              PILLAR_STYLE[primaryPillar]
            )}
          >
            {primaryPillar}
          </span>
          {isSelected ? (
            <span className="flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Check className="size-2.5" strokeWidth={2.25} />
            </span>
          ) : null}
        </div>
      </div>

      <p className="truncate text-xs text-muted-foreground">
        {snippet || 'Customizable activity'}
      </p>
    </button>
  );
});
