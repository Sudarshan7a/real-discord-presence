import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  FUNCTION_ENCYCLOPEDIA,
  type FunctionDocEntry,
} from '@/features/learning/functionEncyclopediaData';

const LAYERS: ReadonlyArray<'All' | FunctionDocEntry['layer']> = [
  'All',
  'Discord Transport',
  'Core & Orchestration',
  'Detectors (A/B/C/D)',
  'V4 Deep Intelligence',
  'Games, Stub & Storage',
  'Electron Main & Preload',
  'React Studio UI',
  'Rust Sidecars & Scripts',
];

export function FunctionEncyclopedia() {
  const [query, setQuery] = useState('');
  const [layer, setLayer] = useState<'All' | FunctionDocEntry['layer']>('All');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FUNCTION_ENCYCLOPEDIA.filter((entry) => {
      if (layer !== 'All' && entry.layer !== layer) return false;
      if (!q) return true;
      return (
        entry.filePath.toLowerCase().includes(q) ||
        entry.plainPurpose.toLowerCase().includes(q) ||
        entry.functions.some((fn) => fn.toLowerCase().includes(q))
      );
    });
  }, [layer, query]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-card/40 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Complete File &amp; Function Encyclopedia
            </h3>
            <p className="text-xs text-muted-foreground">
              Search any file path, function name, or feature keyword across TypeScript, Electron, React, and Rust.
            </p>
          </div>
          <Badge variant="outline" size="sm" className="font-mono text-[10px] tabular-nums">
            {filtered.length} / {FUNCTION_ENCYCLOPEDIA.length} modules
          </Badge>
        </div>

        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" strokeWidth={1.75} />
          <Input
            size="sm"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search e.g. pipe, setActivity, PrestigeGate, Flow, stub, webpack..."
            className="pl-8"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {LAYERS.map((l) => (
            <Button
              key={l}
              size="xs"
              variant={layer === l ? 'default' : 'outline'}
              onClick={() => setLayer(l)}
            >
              {l}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        {filtered.map((entry) => (
          <div
            key={entry.filePath}
            className="flex flex-col gap-2 rounded-xl border border-border bg-card/50 p-3.5"
          >
            <div className="flex items-start justify-between gap-2">
              <code className="font-mono text-xs font-semibold text-primary break-all">
                {entry.filePath}
              </code>
              <Badge variant="secondary" size="sm" className="shrink-0 text-[10px]">
                {entry.layer}
              </Badge>
            </div>
            <p className="text-xs text-foreground/90">{entry.plainPurpose}</p>
            <div className="flex flex-wrap gap-1 pt-0.5">
              {entry.functions.map((fn) => (
                <code
                  key={fn}
                  className="rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                >
                  {fn}
                </code>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
