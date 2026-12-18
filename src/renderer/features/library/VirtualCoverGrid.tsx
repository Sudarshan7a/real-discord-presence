import { useCallback, useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { GameCoverCard } from '@/features/library/GameCoverCard';
import { openGameInStage } from '@/features/library/gameActions';
import type { GameCatalogItem } from '@/features/library/types';
import { usePresenceStore } from '@/store/usePresenceStore';
import { useShellStore } from '@/store/useShellStore';

const MIN_CARD_WIDTH = 164;
const GAP = 12;
const FOOTER_HEIGHT = 48;

let savedGridOffset = 0;

export function VirtualCoverGrid({ items }: { items: GameCatalogItem[] }) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const selectedGameId = useShellStore((s) => s.selectedGameId);
  const activeGameId = usePresenceStore((s) => s.activePresence.gameId);

  const [layout, setLayout] = useState({ lanes: 3, colWidth: 180 });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.max(320, el.clientWidth - 24);
      const lanes = Math.max(2, Math.floor((w + GAP) / (MIN_CARD_WIDTH + GAP)));
      const colWidth = Math.floor((w - GAP * (lanes - 1)) / lanes);
      setLayout((prev) =>
        prev.lanes === lanes && prev.colWidth === colWidth ? prev : { lanes, colWidth }
      );
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rowHeight = Math.round(layout.colWidth * (4 / 3)) + FOOTER_HEIGHT + GAP;
  const rowCount = Math.ceil(items.length / layout.lanes);

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => viewportRef.current,
    estimateSize: () => rowHeight,
    overscan: 3,
    initialOffset: savedGridOffset,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [rowHeight, layout.lanes, virtualizer]);

  useEffect(() => {
    if (!selectedGameId) return;
    const idx = items.findIndex((i) => i.id === selectedGameId);
    if (idx >= 0) {
      virtualizer.scrollToIndex(Math.floor(idx / layout.lanes), { align: 'center' });
    }
  }, [selectedGameId, items, layout.lanes, virtualizer]);

  const handleSelect = useCallback((item: GameCatalogItem) => {
    void openGameInStage(item, false);
  }, []);

  const handleQuickApply = useCallback((item: GameCatalogItem) => {
    void openGameInStage(item, true);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (items.length === 0) return;
    const curIdx = Math.max(0, items.findIndex((i) => i.id === selectedGameId));
    let nextIdx = curIdx;
    if (e.key === 'ArrowRight') nextIdx = Math.min(items.length - 1, curIdx + 1);
    else if (e.key === 'ArrowLeft') nextIdx = Math.max(0, curIdx - 1);
    else if (e.key === 'ArrowDown') nextIdx = Math.min(items.length - 1, curIdx + layout.lanes);
    else if (e.key === 'ArrowUp') nextIdx = Math.max(0, curIdx - layout.lanes);
    else if (e.key === 'Enter') {
      e.preventDefault();
      const cur = items[curIdx];
      if (cur) void openGameInStage(cur, e.shiftKey);
      return;
    } else {
      return;
    }

    e.preventDefault();
    const next = items[nextIdx];
    if (next) {
      useShellStore.getState().selectGame(next.id);
      virtualizer.scrollToIndex(Math.floor(nextIdx / layout.lanes), { align: 'auto' });
    }
  };

  return (
    <div
      ref={viewportRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onScroll={(e) => {
        savedGridOffset = e.currentTarget.scrollTop;
      }}
      data-slot="virtual-cover-grid"
      className="base-ui-disable-scrollbar min-h-0 flex-1 overflow-y-auto p-3 outline-none"
    >
      <div
        style={{ height: virtualizer.getTotalSize() }}
        className="relative w-full"
      >
        {virtualizer.getVirtualItems().map((vRow) => {
          const startIdx = vRow.index * layout.lanes;
          const rowItems = items.slice(startIdx, startIdx + layout.lanes);
          return (
            <div
              key={vRow.index}
              style={{
                transform: `translateY(${vRow.start}px)`,
                gridTemplateColumns: `repeat(${layout.lanes}, minmax(0, 1fr))`,
                gap: `${GAP}px`,
              }}
              className="absolute top-0 left-0 grid w-full"
            >
              {rowItems.map((item) => (
                <GameCoverCard
                  key={item.id}
                  item={item}
                  isSelected={selectedGameId === item.id}
                  isActivePresence={activeGameId === item.id}
                  onSelect={handleSelect}
                  onQuickApply={handleQuickApply}
                />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
