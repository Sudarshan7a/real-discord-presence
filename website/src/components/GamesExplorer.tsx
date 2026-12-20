import { useMemo, useState } from 'react';
import gamesData from '../data/games.json';

interface Game {
  packId: string;
  title: string;
  category: string;
  channels: string[];
  soloLocked: boolean;
  appId: string;
}

const GAMES = gamesData as Game[];

const CATEGORY_LABELS: Record<string, string> = {
  flagship: 'Flagship',
  competitive: 'Competitive',
  arpg_extraction: 'ARPG · Extraction',
  mmo_sim_indie: 'MMO · Sim · Indie',
};

const CATEGORY_ORDER = ['flagship', 'competitive', 'arpg_extraction', 'mmo_sim_indie'];

function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category.replace(/_/g, ' ');
}

export default function GamesExplorer() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');

  const categories = useMemo(() => {
    const present = new Set(GAMES.map((g) => g.category));
    return CATEGORY_ORDER.filter((c) => present.has(c));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAMES.filter((game) => {
      if (category !== 'all' && game.category !== category) return false;
      if (!q) return true;
      return (
        game.title.toLowerCase().includes(q) ||
        game.packId.toLowerCase().includes(q) ||
        categoryLabel(game.category).toLowerCase().includes(q)
      );
    }).sort((a, b) => a.title.localeCompare(b.title));
  }, [category, query]);

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="relative block w-full sm:max-w-xs">
          <span className="sr-only">Search supported games</span>
          <svg
            viewBox="0 0 16 16"
            className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <circle cx="7" cy="7" r="4.5" />
            <path d="m10.5 10.5 3 3" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search 63 games..."
            aria-label="Search supported games"
            className="mono w-full rounded-lg border border-hairline bg-surface py-2 pr-3 pl-9 text-xs text-ink placeholder:text-muted focus:border-accent/60 focus:outline-none"
          />
        </label>
        <span className="mono text-xs text-muted tabular-nums">
          {filtered.length} / {GAMES.length} games
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
        <button
          type="button"
          aria-pressed={category === 'all'}
          onClick={() => setCategory('all')}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
            category === 'all'
              ? 'border-accent/60 bg-accent/15 text-ink'
              : 'border-hairline bg-surface text-muted hover:text-ink'
          }`}
        >
          All
        </button>
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            aria-pressed={category === cat}
            onClick={() => setCategory(cat)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              category === cat
                ? 'border-accent/60 bg-accent/15 text-ink'
                : 'border-hairline bg-surface text-muted hover:text-ink'
            }`}
          >
            {categoryLabel(cat)}
          </button>
        ))}
      </div>

      <ul className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filtered.map((game) => (
          <li
            key={game.packId}
            className="flex flex-col gap-2 rounded-xl border border-hairline bg-surface p-3.5 transition-colors hover:border-accent/40"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-sm font-semibold leading-snug">{game.title}</span>
              {game.soloLocked ? (
                <span className="mono shrink-0 rounded border border-hairline px-1.5 py-0.5 text-[9px] text-muted">
                  SOLO
                </span>
              ) : null}
            </div>
            <div className="mt-auto flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted">{categoryLabel(game.category)}</span>
              <span className="mono flex gap-1 text-[10px] text-muted">
                {game.channels.map((channel) => (
                  <span key={channel} className="rounded bg-raised px-1.5 py-0.5">
                    {channel}
                  </span>
                ))}
              </span>
            </div>
          </li>
        ))}
      </ul>

      {filtered.length === 0 ? (
        <p className="mt-8 text-center text-sm text-muted">
          No game matches that search. Try another title or clear the filter.
        </p>
      ) : null}
    </div>
  );
}
