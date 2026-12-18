import { memo, useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Pin } from 'lucide-react';
import { openGameInStage } from '@/features/library/gameActions';
import { GameContextMenu } from '@/features/library/GameContextMenu';
import {
  getGameInitials,
  getMonogramColors,
  type GameCatalogItem,
} from '@/features/library/types';
import { useResolvedGameIcon } from '@/hooks/useResolvedGameIcon';
import { cn } from '@/lib/utils';
import { usePresenceStore } from '@/store/usePresenceStore';
import { useShellStore } from '@/store/useShellStore';
import { useThemeStore } from '@/store/useThemeStore';

const CLUSTER_DOT: Record<'A' | 'B' | 'C' | 'D', string> = {
  A: 'bg-cluster-a',
  B: 'bg-cluster-b',
  C: 'bg-cluster-c',
  D: 'bg-cluster-d',
};

let savedSidebarOffset = 0;

interface RowProps {
  item: GameCatalogItem;
  isSelected: boolean;
  isActive: boolean;
  height: number;
  start: number;
}

const SidebarGameRow = memo(function SidebarGameRow({
  item,
  isSelected,
  isActive,
  height,
  start,
}: RowProps) {
  const { iconUrl: resolvedIconUrl, reportError } = useResolvedGameIcon(
    item.id,
    item.clientId,
    item.iconUrl
  );
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [resolvedIconUrl]);

  const showIcon = Boolean(resolvedIconUrl && !imgFailed);
  const monogram = getMonogramColors(item.id);
  return (
    <div
      style={{ height, transform: `translateY(${start}px)` }}
      className="absolute top-0 left-0 w-full px-1.5"
    >
      <div
        role="button"
        tabIndex={-1}
        onClick={() => void openGameInStage(item, false)}
        className={cn(
          'group relative flex h-full w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left transition-colors',
          isSelected
            ? 'bg-accent text-accent-foreground'
            : 'text-sidebar-foreground hover:bg-sidebar-accent'
        )}
      >
        {isActive ? (
          <span className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-primary" />
        ) : null}

        {showIcon ? (
          <img
            src={resolvedIconUrl ?? undefined}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => {
              setImgFailed(true);
              reportError();
            }}
            className="size-[26px] shrink-0 rounded-sm object-cover"
          />
        ) : (
          <div
            className="flex size-[26px] shrink-0 items-center justify-center rounded-sm text-[10px] font-semibold"
            style={{ backgroundColor: monogram.bg, color: monogram.fg }}
          >
            {getGameInitials(item.title)}
          </div>
        )}

        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
          {item.title}
        </span>

        <div className="flex shrink-0 items-center gap-1.5">
          {item.clusterBadge ? (
            <span className={cn('size-1.5 rounded-full', CLUSTER_DOT[item.clusterBadge])} />
          ) : null}
          {item.isPinned ? (
            <Pin className="size-3 text-muted-foreground" strokeWidth={1.75} />
          ) : null}
          <div className="opacity-0 group-hover:opacity-100">
            <GameContextMenu item={item} />
          </div>
        </div>
      </div>
    </div>
  );
});

export function VirtualSidebarList({ items }: { items: GameCatalogItem[] }) {
  const parentRef = useRef<HTMLDivElement | null>(null);
  const selectedGameId = useShellStore((s) => s.selectedGameId);
  const activeGameId = usePresenceStore((s) => s.activePresence.gameId);
  const density = useThemeStore((s) => s.density);
  const rowHeight = density === 'compact' || density === 'mini' ? 32 : 40;

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan: 10,
    initialOffset: savedSidebarOffset,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [rowHeight, virtualizer]);

  useEffect(() => {
    if (!selectedGameId) return;
    const idx = items.findIndex((i) => i.id === selectedGameId);
    if (idx >= 0) {
      virtualizer.scrollToIndex(idx, { align: 'auto' });
    }
  }, [selectedGameId, items, virtualizer]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (items.length === 0) return;
    const curIdx = Math.max(0, items.findIndex((i) => i.id === selectedGameId));
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextIdx = Math.min(items.length - 1, curIdx + 1);
      const next = items[nextIdx];
      if (next) {
        useShellStore.getState().selectGame(next.id);
        virtualizer.scrollToIndex(nextIdx, { align: 'auto' });
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevIdx = Math.max(0, curIdx - 1);
      const prev = items[prevIdx];
      if (prev) {
        useShellStore.getState().selectGame(prev.id);
        virtualizer.scrollToIndex(prevIdx, { align: 'auto' });
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const cur = items[curIdx];
      if (cur) void openGameInStage(cur, e.shiftKey);
    }
  };

  return (
    <div
      ref={parentRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onScroll={(e) => {
        savedSidebarOffset = e.currentTarget.scrollTop;
      }}
      data-slot="virtual-sidebar-list"
      className="base-ui-disable-scrollbar min-h-0 flex-1 overflow-y-auto py-1 outline-none"
    >
      <div
        style={{ height: virtualizer.getTotalSize() }}
        className="relative w-full"
      >
        {virtualizer.getVirtualItems().map((vItem) => {
          const item = items[vItem.index];
          if (!item) return null;
          return (
            <SidebarGameRow
              key={item.id}
              item={item}
              isSelected={selectedGameId === item.id}
              isActive={activeGameId === item.id}
              height={vItem.size}
              start={vItem.start}
            />
          );
        })}
      </div>
    </div>
  );
}
