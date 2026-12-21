import React, { useState } from 'react';
import {
  MAX_SUPPRESSED_APPS,
  type ActivityPriorityMode,
  type PriorityRegistryConfig,
  type RegisteredGamesSyncMode,
} from '../../native-engine/priority-registry-types';
import {
  COMMON_COMPETING_APP_CHIPS,
  addSuppressedAppName,
  removeSuppressedAppName,
} from '../lib/priority-registry-formatters';

export interface PriorityRegistrySettingsCardProps {
  config: PriorityRegistryConfig;
  saving?: boolean;
  onChange: (patch: Partial<PriorityRegistryConfig>) => void;
}

const PRIORITY_OPTIONS: ReadonlyArray<{
  value: ActivityPriorityMode;
  label: string;
  description: string;
}> = [
  {
    value: 'merged',
    label: 'Merged (Default)',
    description: 'Unifies PID & App ID; follows Discord native ordering.',
  },
  {
    value: 'top_priority',
    label: 'Top Priority',
    description: 'Hoists emulated game to slot #1 over Spotify & background apps (Engine B).',
  },
  {
    value: 'exclusive',
    label: 'Exclusive',
    description: 'Hides competing non-custom activities while emulating (Engine B).',
  },
];

const REGISTRY_OPTIONS: ReadonlyArray<{
  value: RegisteredGamesSyncMode;
  label: string;
  description: string;
}> = [
  {
    value: 'verified_and_override',
    label: 'All Games (Verified + Override)',
    description: 'Keeps Verified badges for detectable games; uses override fallback for RPC-only titles.',
  },
  {
    value: 'verified_only',
    label: 'Verified Detectable Only',
    description: 'Only syncs games matched in Discord’s detectable catalog.',
  },
  {
    value: 'off',
    label: 'Off',
    description: 'Does not register emulated games in Settings -> Registered Games.',
  },
];

export const PriorityRegistrySettingsCard: React.FC<
  PriorityRegistrySettingsCardProps
> = ({ config, saving = false, onChange }) => {
  const [draftApp, setDraftApp] = useState('');

  const handleAddApp = (rawName: string) => {
    const next = addSuppressedAppName(config.suppressedAppNames, rawName);
    if (next.length !== config.suppressedAppNames.length) {
      onChange({ suppressedAppNames: next });
    }
    setDraftApp('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleAddApp(draftApp);
  };

  return (
    <section
      aria-label="Activity Priority and Registered Games"
      className="rounded-lg border border-zinc-800 bg-zinc-950/90 p-4 text-zinc-100"
    >
      <header className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-zinc-100">
            Activity Priority &amp; Registered Games
          </h3>
          <p className="mt-0.5 text-xs text-zinc-400">
            Control Discord profile ordering and Settings → Registered Games persistence.
          </p>
        </div>
        {saving && (
          <span className="text-xs font-mono text-zinc-400 tabular-nums">
            Saving…
          </span>
        )}
      </header>

      {/* Activity Priority Selector */}
      <div className="mb-4">
        <div className="mb-1.5 text-xs font-medium text-zinc-300">
          Activity Priority
        </div>
        <div
          role="radiogroup"
          aria-label="Activity Priority Mode"
          className="grid grid-cols-1 gap-2 sm:grid-cols-3"
        >
          {PRIORITY_OPTIONS.map((opt) => {
            const active = config.priorityMode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={saving}
                onClick={() => onChange({ priorityMode: opt.value })}
                className={`rounded-md border p-2.5 text-left transition-colors ${
                  active
                    ? 'border-emerald-500/70 bg-emerald-950/30 text-zinc-50'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="text-xs font-semibold">{opt.label}</div>
                <div className="mt-1 text-[11px] leading-snug text-zinc-400">
                  {opt.description}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Registered Games Sync Selector */}
      <div className="mb-4">
        <div className="mb-1.5 text-xs font-medium text-zinc-300">
          Registered Games Sync
        </div>
        <div
          role="radiogroup"
          aria-label="Registered Games Sync Mode"
          className="grid grid-cols-1 gap-2 sm:grid-cols-3"
        >
          {REGISTRY_OPTIONS.map((opt) => {
            const active = config.registeredGamesSyncMode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={saving}
                onClick={() => onChange({ registeredGamesSyncMode: opt.value })}
                className={`rounded-md border p-2.5 text-left transition-colors ${
                  active
                    ? 'border-emerald-500/70 bg-emerald-950/30 text-zinc-50'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="text-xs font-semibold">{opt.label}</div>
                <div className="mt-1 text-[11px] leading-snug text-zinc-400">
                  {opt.description}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Demote Competing Apps Tag Input */}
      <div>
        <div className="mb-1 flex items-center justify-between">
          <label
            htmlFor="suppressed-app-input"
            className="text-xs font-medium text-zinc-300"
          >
            Demote Competing Apps (Engine B)
          </label>
          <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
            {config.suppressedAppNames.length}/{MAX_SUPPRESSED_APPS}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            id="suppressed-app-input"
            type="text"
            value={draftApp}
            onChange={(e) => setDraftApp(e.target.value)}
            placeholder="Add app name (e.g. Freebuff, Visual Studio Code)"
            disabled={saving}
            className="flex-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-zinc-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={saving || !draftApp.trim()}
            className="rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-40"
          >
            Add
          </button>
        </form>

        {/* Quick-add preset chips */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-zinc-500">Quick add:</span>
          {COMMON_COMPETING_APP_CHIPS.filter(
            (chip) =>
              !config.suppressedAppNames.some(
                (existing) => existing.toLowerCase() === chip.toLowerCase(),
              ),
          ).map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={saving}
              onClick={() => handleAddApp(chip)}
              className="rounded border border-zinc-800 bg-zinc-900/70 px-2 py-0.5 text-[11px] text-zinc-300 hover:border-zinc-600 hover:text-zinc-100"
            >
              + {chip}
            </button>
          ))}
        </div>

        {/* Active suppressed tags */}
        {config.suppressedAppNames.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {config.suppressedAppNames.map((appName) => (
              <span
                key={appName}
                className="inline-flex items-center gap-1.5 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-xs text-zinc-200"
              >
                <span>{appName}</span>
                <button
                  type="button"
                  aria-label={`Remove ${appName}`}
                  disabled={saving}
                  onClick={() =>
                    onChange({
                      suppressedAppNames: removeSuppressedAppName(
                        config.suppressedAppNames,
                        appName,
                      ),
                    })
                  }
                  className="text-zinc-400 hover:text-rose-400"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
