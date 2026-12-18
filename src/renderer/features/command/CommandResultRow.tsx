import { memo, type ReactNode } from 'react';
import type { Result } from 'fuzzysort';
import { Badge } from '@/components/ui/badge';
import { Kbd } from '@/components/ui/kbd';
import { HighlightText } from '@/features/command/HighlightText';
import { cn } from '@/lib/utils';

interface CommandResultRowProps {
  icon: ReactNode;
  titleResult?: Result | null;
  titleFallback: string;
  subtitle?: string;
  matchedAlias?: string | null;
  clusterBadge?: 'A' | 'B' | 'C' | 'D' | null;
  shortcut?: string;
  badgeText?: string;
}

const CLUSTER_DOT: Record<'A' | 'B' | 'C' | 'D', string> = {
  A: 'bg-cluster-a',
  B: 'bg-cluster-b',
  C: 'bg-cluster-c',
  D: 'bg-cluster-d',
};

export const CommandResultRow = memo(function CommandResultRow({
  icon,
  titleResult,
  titleFallback,
  subtitle,
  matchedAlias,
  clusterBadge,
  shortcut,
  badgeText,
}: CommandResultRowProps) {
  return (
    <div className="flex w-full items-center justify-between gap-3">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <div className="flex size-6 shrink-0 items-center justify-center rounded border border-border bg-card text-muted-foreground">
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 truncate text-xs font-medium text-foreground">
            <HighlightText result={titleResult} fallback={titleFallback} />
            {matchedAlias ? (
              <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                alias: {matchedAlias}
              </span>
            ) : null}
          </div>
          {subtitle ? (
            <div className="truncate text-[11px] text-muted-foreground">{subtitle}</div>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {clusterBadge ? (
          <span className="inline-flex items-center gap-1 rounded border border-border bg-background/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            <span className={cn('size-1.5 rounded-full', CLUSTER_DOT[clusterBadge])} />
            {clusterBadge}
          </span>
        ) : null}
        {badgeText ? (
          <Badge variant="secondary" size="sm" className="text-[10px]">
            {badgeText}
          </Badge>
        ) : null}
        {shortcut ? <Kbd className="text-[10px]">{shortcut}</Kbd> : null}
      </div>
    </div>
  );
});
