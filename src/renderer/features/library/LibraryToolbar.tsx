import { LayoutGrid, List, Search, X } from 'lucide-react';
import { executeAction } from '@/actions/actionRegistry';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip';
import type { LibraryFilterMode } from '@/features/library/types';
import { useShellStore } from '@/store/useShellStore';

const FILTERS: ReadonlyArray<{ id: LibraryFilterMode; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'flagship', label: 'Flagship' },
  { id: 'live', label: 'Live Auto' },
  { id: 'pinned', label: 'Pinned' },
];

interface LibraryToolbarProps {
  filterMode: LibraryFilterMode;
  onFilterModeChange: (mode: LibraryFilterMode) => void;
  query: string;
  onQueryChange: (q: string) => void;
  filteredCount: number;
  totalCount: number;
  compact?: boolean;
}

export function LibraryToolbar({
  filterMode,
  onFilterModeChange,
  query,
  onQueryChange,
  filteredCount,
  totalCount,
  compact = false,
}: LibraryToolbarProps) {
  const libraryViewMode = useShellStore((s) => s.libraryViewMode);

  return (
    <div className="flex flex-col gap-2 border-b border-border p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">Game Library</span>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
            {filteredCount.toLocaleString()} / {totalCount.toLocaleString()}
          </span>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Switch Grid / Compact List"
                  onClick={() => void executeAction('ui.toggleLibraryView')}
                >
                  {libraryViewMode === 'grid' ? (
                    <List className="size-3.5" strokeWidth={1.75} />
                  ) : (
                    <LayoutGrid className="size-3.5" strokeWidth={1.75} />
                  )}
                </Button>
              }
            />
            <TooltipPopup>Switch Grid / List (Ctrl+G)</TooltipPopup>
          </Tooltip>
        </div>
      </div>

      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-2.5 z-10 size-3.5 text-muted-foreground" strokeWidth={1.75} />
        <Input
          size="sm"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Filter games or aliases..."
          aria-label="Filter games"
          className="pl-7 pr-7"
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear filter"
            onClick={() => onQueryChange('')}
            className="absolute right-2 rounded p-0.5 text-muted-foreground hover:text-foreground"
          >
            <X className="size-3" strokeWidth={1.75} />
          </button>
        ) : null}
      </div>

      <SegmentedControl size="sm" className="w-full" aria-label="Library filter mode">
        {FILTERS.map((f) => (
          <SegmentedControlItem
            key={f.id}
            data-checked={filterMode === f.id ? '' : undefined}
            onClick={() => onFilterModeChange(f.id)}
            className={compact ? 'flex-1 px-1.5 text-[11px]' : 'flex-1 text-xs'}
          >
            {f.label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </div>
  );
}
