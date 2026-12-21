import React from 'react';
import type { PriorityRegistryDiagnostics } from '../../native-engine/priority-registry-types';
import {
  formatPidSourceBadge,
  formatRegisteredGamesBadge,
  formatStoreHooksBadge,
  type BadgeTone,
} from '../lib/priority-registry-formatters';

export interface PriorityRegistryInspectorStripProps {
  diagnostics: PriorityRegistryDiagnostics;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  ok: 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300',
  warn: 'border-amber-500/40 bg-amber-950/40 text-amber-300',
  error: 'border-rose-500/40 bg-rose-950/40 text-rose-300',
  muted: 'border-zinc-700/70 bg-zinc-900/70 text-zinc-400',
};

export const PriorityRegistryInspectorStrip: React.FC<
  PriorityRegistryInspectorStripProps
> = ({ diagnostics }) => {
  const hooks = formatStoreHooksBadge(diagnostics.storeHooks);
  const pid = formatPidSourceBadge(
    diagnostics.activePidSource,
    diagnostics.activePid,
  );
  const registry = formatRegisteredGamesBadge(diagnostics.lastRegisteredGamesSync);

  const pills = [
    { title: 'Priority Hooks', badge: hooks },
    { title: 'Active PID', badge: pid },
    { title: 'Registered Games', badge: registry },
  ];

  return (
    <div
      aria-label="Priority and Registered Games Diagnostics"
      className="grid grid-cols-1 gap-2 rounded-md border border-zinc-800 bg-zinc-950 p-2.5 sm:grid-cols-3"
    >
      {pills.map(({ title, badge }) => (
        <div
          key={title}
          className="rounded border border-zinc-800/90 bg-zinc-900/60 px-2.5 py-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-zinc-400">{title}</span>
            <span
              className={`rounded border px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${TONE_CLASSES[badge.tone]}`}
            >
              {badge.label}
            </span>
          </div>
          <div
            title={badge.detail}
            className="mt-1 truncate text-[11px] text-zinc-400 tabular-nums"
          >
            {badge.detail}
          </div>
        </div>
      ))}
    </div>
  );
};
