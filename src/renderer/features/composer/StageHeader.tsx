import { useEffect, useState } from 'react';
import { GitBranch, Headphones, Pin, Radio } from 'lucide-react';
import type { GameActivityPack } from '@shared/pack-schema';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useChameleonTheme } from '@/hooks/useChameleonTheme';
import { useResolvedGameIcon } from '@/hooks/useResolvedGameIcon';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@/components/ui/segmented-control';
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip';
import { getGameInitials, getMonogramColors } from '@/features/library/types';
import { cn } from '@/lib/utils';
import { useShellStore } from '@/store/useShellStore';

const CLUSTER_LABEL = {
  A_LOCAL_API: { short: 'Cluster A · Local API', dot: 'bg-cluster-a' },
  B_LOG_TAIL: { short: 'Cluster B · Log Tail', dot: 'bg-cluster-b' },
  C_WINDOW_MOD: { short: 'Cluster C · Window / Mod', dot: 'bg-cluster-c' },
  D_PASSIVE_OCR: { short: 'Cluster D · Vision OCR', dot: 'bg-cluster-d' },
  E_MANUAL_FLOW: { short: 'Manual / Flow', dot: 'bg-muted-foreground' },
} as const;

interface StageHeaderProps {
  pack: GameActivityPack;
  iconUrl?: string | null;
  isPinned: boolean;
  canPin: boolean;
  onTogglePin: () => void;
}

export function StageHeader({
  pack,
  iconUrl,
  isPinned,
  canPin,
  onTogglePin,
}: StageHeaderProps) {
  const { iconUrl: resolvedIconUrl, reportError } = useResolvedGameIcon(
    pack.gameId,
    pack.discordAppId,
    iconUrl
  );
  useChameleonTheme(pack.discordAppId, resolvedIconUrl);
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [pack.gameId, resolvedIconUrl]);

  const activeWorkspace = useShellStore((s) => s.activeWorkspace);
  const setWorkspace = useShellStore((s) => s.setWorkspace);
  const monogram = getMonogramColors(pack.gameId);
  const clusterInfo = CLUSTER_LABEL[pack.primaryCluster];
  const showIcon = Boolean(resolvedIconUrl && resolvedIconUrl.startsWith('https://') && !imgFailed);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 pt-4 pb-3">
      <div className="flex min-w-0 items-center gap-3">
        <div
          className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border text-xs font-semibold"
          style={showIcon ? undefined : { backgroundColor: monogram.bg, color: monogram.fg }}
        >
          {showIcon ? (
            <img
              src={resolvedIconUrl ?? undefined}
              alt={pack.title}
              referrerPolicy="no-referrer"
              className="size-full object-cover"
              onError={() => {
                setImgFailed(true);
                reportError();
              }}
            />
          ) : (
            getGameInitials(pack.title)
          )}
        </div>

        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold tracking-tight text-foreground">
            {pack.title}
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <Tooltip>
              <TooltipTrigger render={<Badge variant="outline" size="sm" className="text-[10px]" />}>
                Curated Pack
              </TooltipTrigger>
              <TooltipPopup>
                Resolution priority: User Override (%APPDATA%) &gt; Curated Pack &gt; Universal Archetype
              </TooltipPopup>
            </Tooltip>

            <Badge variant="outline" size="sm" className="gap-1.5 text-[10px]">
              <span className={cn('size-1.5 rounded-full', clusterInfo.dot)} />
              <span>{clusterInfo.short}</span>
            </Badge>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {canPin ? (
          <Button
            size="xs"
            variant={isPinned ? 'secondary' : 'outline'}
            onClick={onTogglePin}
            aria-label="Pin game"
          >
            <Pin className="size-3" strokeWidth={1.75} />
            <span>{isPinned ? 'Pinned' : 'Pin'}</span>
          </Button>
        ) : null}

        <SegmentedControl size="sm">
          <SegmentedControlItem
            aria-pressed={activeWorkspace === 'stage'}
            data-selected={activeWorkspace === 'stage' ? '' : undefined}
            onClick={() => setWorkspace('stage')}
          >
            <Radio className="size-3" strokeWidth={1.75} />
            <span>Stage</span>
          </SegmentedControlItem>
          <SegmentedControlItem
            aria-pressed={activeWorkspace === 'flows'}
            data-selected={activeWorkspace === 'flows' ? '' : undefined}
            onClick={() => setWorkspace('flows')}
          >
            <GitBranch className="size-3" strokeWidth={1.75} />
            <span>Flow Timeline</span>
          </SegmentedControlItem>
          <SegmentedControlItem
            aria-pressed={activeWorkspace === 'audio'}
            data-selected={activeWorkspace === 'audio' ? '' : undefined}
            onClick={() => setWorkspace('audio')}
          >
            <Headphones className="size-3" strokeWidth={1.75} />
            <span>Audio</span>
          </SegmentedControlItem>
        </SegmentedControl>
      </div>
    </div>
  );
}
