import { memo, useEffect, useState } from 'react';
import { Pin } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { GameContextMenu } from '@/features/library/GameContextMenu';
import {
  getGameInitials,
  getMonogramColors,
  type GameCatalogItem,
} from '@/features/library/types';
import { useResolvedGameIcon } from '@/hooks/useResolvedGameIcon';
import { cn } from '@/lib/utils';

const CLUSTER_LABEL: Record<'A' | 'B' | 'C' | 'D', { text: string; dot: string }> = {
  A: { text: 'API', dot: 'bg-cluster-a' },
  B: { text: 'LOG', dot: 'bg-cluster-b' },
  C: { text: 'MOD', dot: 'bg-cluster-c' },
  D: { text: 'OCR', dot: 'bg-cluster-d' },
};

interface GameCoverCardProps {
  item: GameCatalogItem;
  isSelected: boolean;
  isActivePresence: boolean;
  onSelect: (item: GameCatalogItem) => void;
  onQuickApply: (item: GameCatalogItem) => void;
}

export const GameCoverCard = memo(function GameCoverCard({
  item,
  isSelected,
  isActivePresence,
  onSelect,
  onQuickApply,
}: GameCoverCardProps) {
  const { iconUrl: resolvedIconUrl, reportError } = useResolvedGameIcon(
    item.id,
    item.clientId,
    item.iconUrl
  );
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [resolvedIconUrl]);

  const showImage = Boolean(resolvedIconUrl && !imgFailed);
  const monogram = getMonogramColors(item.id);
  const clusterMeta = item.clusterBadge ? CLUSTER_LABEL[item.clusterBadge] : null;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-selected={isSelected}
      onClick={() => onSelect(item)}
      onDoubleClick={() => onQuickApply(item)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.shiftKey) {
          e.preventDefault();
          onQuickApply(item);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(item);
        }
      }}
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-lg border border-border bg-card text-left outline-none',
        'shadow-[inset_0_1px_0_0_var(--border-specular)] transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:border-border-specular',
        'focus-visible:ring-2 focus-visible:ring-ring',
        isSelected && 'border-primary/60',
        isActivePresence && 'ring-1 ring-primary'
      )}
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-surface-1">
        {showImage ? (
          <img
            src={resolvedIconUrl ?? undefined}
            alt={item.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => {
              setImgFailed(true);
              reportError();
            }}
            className="size-full object-cover"
          />
        ) : (
          <div
            className="flex size-full items-center justify-center font-sans text-2xl font-semibold tracking-tight select-none"
            style={{ backgroundColor: monogram.bg, color: monogram.fg }}
          >
            {getGameInitials(item.title)}
          </div>
        )}

        <div className="absolute top-2 left-2 flex items-center gap-1">
          {isActivePresence ? (
            <Badge variant="default" size="sm" className="font-mono text-[10px]">
              LIVE
            </Badge>
          ) : null}
          {item.isPinned ? (
            <span className="flex size-5 items-center justify-center rounded bg-background/80 text-foreground backdrop-blur-xs">
              <Pin className="size-3" strokeWidth={1.75} />
            </span>
          ) : null}
        </div>

        <div className="absolute top-2 right-2 flex items-center gap-1">
          {clusterMeta ? (
            <span className="inline-flex items-center gap-1 rounded border border-border bg-background/85 px-1.5 py-0.5 font-mono text-[10px] text-foreground backdrop-blur-xs">
              <span className={cn('size-1.5 rounded-full', clusterMeta.dot)} />
              {clusterMeta.text}
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex h-12 items-center justify-between gap-1.5 border-t border-border px-2.5">
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium text-foreground">{item.title}</div>
          <div className="truncate text-[11px] text-muted-foreground">{item.genreArchetype}</div>
        </div>
        <div className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
          <GameContextMenu item={item} />
        </div>
      </div>
    </div>
  );
});
