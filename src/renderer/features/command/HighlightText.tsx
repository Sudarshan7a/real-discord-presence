import type { ReactNode } from 'react';
import type { Result } from 'fuzzysort';

interface HighlightTextProps {
  result?: Result | null;
  fallback: string;
}

export function HighlightText({ result, fallback }: HighlightTextProps) {
  if (!result || result.indexes.length === 0) {
    return <span>{fallback}</span>;
  }

  const nodes: ReactNode[] = result.highlight((match, index) => (
    <mark
      key={index}
      className="bg-transparent font-semibold text-foreground underline decoration-primary/70 underline-offset-2"
    >
      {match}
    </mark>
  ));

  return <span>{nodes}</span>;
}
