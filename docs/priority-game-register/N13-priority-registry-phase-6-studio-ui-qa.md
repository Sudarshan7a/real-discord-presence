# N13 — Phase 6: Studio Settings UI, Live Signal Inspector Diagnostics & Windows QA

**Track:** UI, Diagnostics & End-to-End Verification (Completes Track A + Track B)  
**Depends On:** Phases 0–5 (`N7`–`N12`)  
**Runtime Impact:** Exposes user-facing Priority Mode, Competing App Demotion, and Registered Games Sync controls in the desktop studio, streams live store-hook and sync diagnostics into the **Live Signal Inspector** drawer, and validates the full pipeline end-to-end on Windows.

---

## 1. Studio UI & Security Constraints

Every renderer and IPC edit in this phase must obey:
1. **Strict CSP & Zero Unsafe HTML:** Zero `innerHTML` or `dangerouslySetInnerHTML`. Render all game names, store keys, executable paths, and error reasons strictly as React text nodes.
2. **Matte-Dark Studio Aesthetic & `tabular-nums`:** Match existing studio tokens and apply `tabular-nums` to hook counts (`5/5`), PIDs, dwell timers, and timestamps so live updates never shift layout.
3. **Hardened IPC Boundary:** Validate every renderer-to-main config update through `PriorityRegistryConfigSchema` before persisting or forwarding to Engine B / `StubDwellGuard`.
4. **Modular Size & `pnpm` Only:** Keep every file `< 300 LOC`, strict TypeScript (`strict: true`, zero `any`), and run all commands via `pnpm`.

---

## 2. Files to Create / Update

| Action | Path | Purpose |
|---|---|---|
| **Create** | `src/main/ipc-priority-registry.ts` | Zod-validated Electron IPC handlers bridging Settings UI, Engine B config broadcast, and Live Signal Inspector diagnostics (~120 LOC) |
| **Create** | `src/renderer/lib/priority-registry-formatters.ts` | Pure badge/label formatters and suppressed-app tag helpers for fast Vitest coverage (~115 LOC) |
| **Create** | `src/renderer/components/PriorityRegistrySettingsCard.tsx` | Matte-dark Studio Settings panel for Priority Mode, Registered Games Sync, and Competing App chips (~225 LOC) |
| **Create** | `src/renderer/components/PriorityRegistryInspectorStrip.tsx` | Compact `tabular-nums` diagnostic strip for the collapsible Live Signal Inspector drawer (~145 LOC) |
| **Update** | Preload bridge (`src/preload/index.ts` or equivalent) | Expose typed `window.studioApi.priorityRegistry` methods |
| **Update** | Settings view & Live Signal Inspector drawer | Mount `PriorityRegistrySettingsCard` and `PriorityRegistryInspectorStrip` |
| **Create** | `src/renderer/lib/__tests__/priority-registry-formatters.test.ts` | Unit tests for status badges, degradation warnings, and tag sanitization |
| **Create** | `src/main/__tests__/ipc-priority-registry.test.ts` | Unit tests for IPC Zod validation, config fan-out, and diagnostic snapshots |

---

## 3. Implementation: `src/main/ipc-priority-registry.ts`

Create `src/main/ipc-priority-registry.ts`:

```ts
import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import {
  PriorityRegistryConfigSchema,
  type PriorityRegistryConfig,
  type PriorityRegistryDiagnostics,
} from '../native-engine/priority-registry-types';

export const PRIORITY_REGISTRY_IPC_CHANNELS = {
  getConfig: 'priority-registry:get-config',
  updateConfig: 'priority-registry:update-config',
  getDiagnostics: 'priority-registry:get-diagnostics',
  diagnosticsUpdated: 'priority-registry:diagnostics-updated',
} as const;

export interface PriorityRegistryIpcDeps {
  getConfig: () => PriorityRegistryConfig;
  saveConfig: (next: PriorityRegistryConfig) => Promise<void> | void;
  getDiagnostics: () => PriorityRegistryDiagnostics;
  onConfigApplied: (next: PriorityRegistryConfig) => Promise<void> | void;
  getRendererWebContents: () => WebContents | null;
}

export interface PriorityRegistryIpcHandle {
  broadcastDiagnostics(snapshot: PriorityRegistryDiagnostics): void;
  dispose(): void;
}

/**
 * Registers strict, Zod-validated IPC handlers for Activity Priority &
 * Registered Games settings and Live Signal Inspector telemetry.
 */
export function registerPriorityRegistryIpc(
  ipcMain: Pick<IpcMain, 'handle' | 'removeHandler'>,
  deps: PriorityRegistryIpcDeps,
): PriorityRegistryIpcHandle {
  const handleGetConfig = (): PriorityRegistryConfig => deps.getConfig();

  const handleUpdateConfig = async (
    _event: IpcMainInvokeEvent,
    rawPatch: unknown,
  ): Promise<PriorityRegistryConfig> => {
    const current = deps.getConfig();
    const mergedCandidate =
      rawPatch && typeof rawPatch === 'object' && !Array.isArray(rawPatch)
        ? { ...current, ...(rawPatch as Record<string, unknown>) }
        : rawPatch;

    const validated = PriorityRegistryConfigSchema.parse(mergedCandidate);
    await deps.saveConfig(validated);
    await deps.onConfigApplied(validated);
    return validated;
  };

  const handleGetDiagnostics = (): PriorityRegistryDiagnostics =>
    deps.getDiagnostics();

  ipcMain.handle(PRIORITY_REGISTRY_IPC_CHANNELS.getConfig, handleGetConfig);
  ipcMain.handle(PRIORITY_REGISTRY_IPC_CHANNELS.updateConfig, handleUpdateConfig);
  ipcMain.handle(
    PRIORITY_REGISTRY_IPC_CHANNELS.getDiagnostics,
    handleGetDiagnostics,
  );

  return {
    broadcastDiagnostics(snapshot) {
      const wc = deps.getRendererWebContents();
      if (!wc || wc.isDestroyed()) return;
      wc.send(PRIORITY_REGISTRY_IPC_CHANNELS.diagnosticsUpdated, snapshot);
    },

    dispose() {
      ipcMain.removeHandler(PRIORITY_REGISTRY_IPC_CHANNELS.getConfig);
      ipcMain.removeHandler(PRIORITY_REGISTRY_IPC_CHANNELS.updateConfig);
      ipcMain.removeHandler(PRIORITY_REGISTRY_IPC_CHANNELS.getDiagnostics);
    },
  };
}
```

### Preload Exposure Snippet (Add to existing `contextBridge.exposeInMainWorld`)

```ts
priorityRegistry: {
  getConfig: (): Promise<PriorityRegistryConfig> =>
    ipcRenderer.invoke('priority-registry:get-config'),
  updateConfig: (
    patch: Partial<PriorityRegistryConfig>,
  ): Promise<PriorityRegistryConfig> =>
    ipcRenderer.invoke('priority-registry:update-config', patch),
  getDiagnostics: (): Promise<PriorityRegistryDiagnostics> =>
    ipcRenderer.invoke('priority-registry:get-diagnostics'),
  onDiagnosticsUpdated: (
    listener: (snapshot: PriorityRegistryDiagnostics) => void,
  ): (() => void) => {
    const wrapped = (
      _event: Electron.IpcRendererEvent,
      snapshot: PriorityRegistryDiagnostics,
    ) => listener(snapshot);
    ipcRenderer.on('priority-registry:diagnostics-updated', wrapped);
    return () => {
      ipcRenderer.removeListener('priority-registry:diagnostics-updated', wrapped);
    };
  },
},
```

---

## 4. Implementation: `src/renderer/lib/priority-registry-formatters.ts`

Create `src/renderer/lib/priority-registry-formatters.ts`:

```ts
import {
  MAX_APP_NAME_LENGTH,
  MAX_SUPPRESSED_APPS,
  type ActivePidSource,
  type BridgeStoreHookStatus,
  type RegisteredGamesSyncResult,
} from '../../native-engine/priority-registry-types';

export type BadgeTone = 'ok' | 'warn' | 'muted' | 'error';

export interface FormattedBadge {
  label: string;
  detail: string;
  tone: BadgeTone;
}

export const COMMON_COMPETING_APP_CHIPS: readonly string[] = [
  'Freebuff',
  'Visual Studio Code',
  'Cursor',
  'PreMiD',
];

export function addSuppressedAppName(
  current: readonly string[],
  rawInput: string,
): string[] {
  const cleaned = rawInput.trim().slice(0, MAX_APP_NAME_LENGTH);
  if (!cleaned) return [...current];
  const lower = cleaned.toLowerCase();
  if (current.some((item) => item.toLowerCase() === lower)) {
    return [...current];
  }
  if (current.length >= MAX_SUPPRESSED_APPS) {
    return [...current];
  }
  return [...current, cleaned];
}

export function removeSuppressedAppName(
  current: readonly string[],
  target: string,
): string[] {
  const lower = target.trim().toLowerCase();
  return current.filter((item) => item.toLowerCase() !== lower);
}

export function formatStoreHooksBadge(
  status: BridgeStoreHookStatus | null,
): FormattedBadge {
  if (!status || !status.connected) {
    return {
      label: 'Bridge Offline',
      detail: 'Using native Engine A / IPC priority',
      tone: 'muted',
    };
  }

  const hooked = status.hookedStores.length;
  const total = hooked + status.missingStores.length;
  if (status.missingStores.length === 0) {
    return {
      label: `${hooked}/${total} Hooked`,
      detail: `Mode: ${status.priorityMode.replace('_', ' ')}`,
      tone: 'ok',
    };
  }

  return {
    label: `${hooked}/${total} Degraded`,
    detail: `Missing: ${status.missingStores.join(', ')}`,
    tone: 'warn',
  };
}

export function formatPidSourceBadge(
  source: ActivePidSource,
  pid: number | null,
): FormattedBadge {
  const pidText = pid !== null ? `PID ${pid}` : 'Idle';
  switch (source) {
    case 'engine-b':
      return { label: pidText, detail: 'Engine B Synthetic PID', tone: 'ok' };
    case 'engine-a':
      return { label: pidText, detail: 'Engine A Rust Stub PID', tone: 'ok' };
    case 'electron':
      return { label: pidText, detail: 'Electron Fallback PID', tone: 'muted' };
  }
}

export function formatRegisteredGamesBadge(
  result: RegisteredGamesSyncResult | null,
): FormattedBadge {
  if (!result) {
    return {
      label: 'Awaiting Session',
      detail: 'Start a game to sync Settings -> Registered Games',
      tone: 'muted',
    };
  }

  switch (result.status) {
    case 'persisted_verified':
      return {
        label: 'Persisted (Verified)',
        detail: `${result.gameName} via ${result.engine}`,
        tone: 'ok',
      };
    case 'persisted_override':
      return {
        label: 'Persisted (Override)',
        detail: `${result.gameName} via RUNNING_GAME_ADD_OVERRIDE`,
        tone: 'ok',
      };
    case 'pending_poll':
      return {
        label: 'Pending Poll',
        detail: result.reason ?? 'Waiting for Discord RunningGameStore flush',
        tone: 'warn',
      };
    case 'skipped_off':
      return {
        label: 'Sync Off',
        detail: 'Disabled in Studio Settings',
        tone: 'muted',
      };
    case 'skipped_verified_only':
      return {
        label: 'Skipped (Unlisted)',
        detail: 'Enable override fallback to register executables: [] titles',
        tone: 'warn',
      };
    case 'failed':
      return {
        label: 'Sync Failed',
        detail: result.reason ?? 'Could not dispatch Registered Games update',
        tone: 'error',
      };
  }
}
```

---

## 5. Implementation: `src/renderer/components/PriorityRegistrySettingsCard.tsx`

Create `src/renderer/components/PriorityRegistrySettingsCard.tsx` (adapt Tailwind/CSS utility tokens to match your matte-dark studio theme if needed):

```tsx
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
```

---

## 6. Implementation: `src/renderer/components/PriorityRegistryInspectorStrip.tsx`

Create `src/renderer/components/PriorityRegistryInspectorStrip.tsx` and mount it at the top of your collapsible **Live Signal Inspector** drawer:

```tsx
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
```

---

## 7. Unit Tests

### A. `src/renderer/lib/__tests__/priority-registry-formatters.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import {
  addSuppressedAppName,
  formatPidSourceBadge,
  formatRegisteredGamesBadge,
  formatStoreHooksBadge,
  removeSuppressedAppName,
} from '../priority-registry-formatters';

describe('priority-registry-formatters', () => {
  it('adds and removes suppressed app names case-insensitively without duplicates', () => {
    let list = addSuppressedAppName([], '  Freebuff ');
    list = addSuppressedAppName(list, 'freebuff');
    list = addSuppressedAppName(list, 'Visual Studio Code');
    expect(list).toEqual(['Freebuff', 'Visual Studio Code']);

    list = removeSuppressedAppName(list, 'FREEBUFF');
    expect(list).toEqual(['Visual Studio Code']);
  });

  it('formats 5/5 healthy hooks vs degraded Discord store renames', () => {
    expect(formatStoreHooksBadge(null).tone).toBe('muted');

    const healthy = formatStoreHooksBadge({
      connected: true,
      hookedStores: [
        'LocalActivityStore.getActivities',
        'LocalActivityStore.getPrimaryActivity',
        'SelfPresenceStore.getActivities',
        'PresenceStore.getActivities',
        'RunningGameStore',
      ],
      missingStores: [],
      priorityMode: 'top_priority',
      updatedAtMs: 1_766_200_000_000,
    });
    expect(healthy.label).toBe('5/5 Hooked');
    expect(healthy.tone).toBe('ok');

    const degraded = formatStoreHooksBadge({
      connected: true,
      hookedStores: ['LocalActivityStore.getActivities', 'RunningGameStore'],
      missingStores: [
        'LocalActivityStore.getPrimaryActivity',
        'SelfPresenceStore.getActivities',
        'PresenceStore.getActivities',
      ],
      priorityMode: 'top_priority',
      updatedAtMs: 1_766_200_000_000,
    });
    expect(degraded.label).toBe('2/5 Degraded');
    expect(degraded.tone).toBe('warn');
    expect(degraded.detail).toContain('SelfPresenceStore.getActivities');
  });

  it('formats PID source and Registered Games sync statuses accurately', () => {
    expect(formatPidSourceBadge('engine-b', 915001)).toEqual({
      label: 'PID 915001',
      detail: 'Engine B Synthetic PID',
      tone: 'ok',
    });

    const overrideRes = formatRegisteredGamesBadge({
      appId: '1400000000000000001',
      gameName: 'Marathon',
      engine: 'engine-b',
      status: 'persisted_override',
      verified: false,
      timestampMs: 1_766_200_000_000,
    });
    expect(overrideRes.label).toBe('Persisted (Override)');
    expect(overrideRes.tone).toBe('ok');
  });
});
```

### B. `src/main/__tests__/ipc-priority-registry.test.ts`

```ts
import { describe, expect, it, vi } from 'vitest';
import {
  PRIORITY_REGISTRY_IPC_CHANNELS,
  registerPriorityRegistryIpc,
} from '../ipc-priority-registry';
import {
  DEFAULT_PRIORITY_REGISTRY_CONFIG,
  type PriorityRegistryConfig,
  type PriorityRegistryDiagnostics,
} from '../../native-engine/priority-registry-types';

describe('ipc-priority-registry', () => {
  it('validates config patches via Zod, persists, notifies engines, and broadcasts diagnostics', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>();
    const fakeIpcMain = {
      handle: vi.fn((ch: string, fn: (...args: unknown[]) => unknown) => {
        handlers.set(ch, fn);
      }),
      removeHandler: vi.fn((ch: string) => {
        handlers.delete(ch);
      }),
    };

    let stored: PriorityRegistryConfig = { ...DEFAULT_PRIORITY_REGISTRY_CONFIG };
    const onConfigApplied = vi.fn();
    const send = vi.fn();

    const diagnostics: PriorityRegistryDiagnostics = {
      activePidSource: 'engine-b',
      activePid: 915001,
      storeHooks: null,
      lastRegisteredGamesSync: null,
    };

    const handle = registerPriorityRegistryIpc(fakeIpcMain, {
      getConfig: () => stored,
      saveConfig: (next) => {
        stored = next;
      },
      getDiagnostics: () => diagnostics,
      onConfigApplied,
      getRendererWebContents: () =>
        ({
          isDestroyed: () => false,
          send,
        }) as unknown as Electron.WebContents,
    });

    const updateHandler = handlers.get(PRIORITY_REGISTRY_IPC_CHANNELS.updateConfig)!;
    const updated = (await updateHandler(
      {},
      {
        priorityMode: 'top_priority',
        suppressedAppNames: ['Freebuff', 'freebuff', '  Cursor  '],
      },
    )) as PriorityRegistryConfig;

    expect(updated.priorityMode).toBe('top_priority');
    expect(updated.suppressedAppNames).toEqual(['Freebuff', 'Cursor']);
    expect(onConfigApplied).toHaveBeenCalledWith(updated);

    // Rejects invalid enum values from renderer
    await expect(
      updateHandler({}, { priorityMode: 'hacked_mode' }),
    ).rejects.toThrow();

    // Broadcasts live diagnostics to renderer
    handle.broadcastDiagnostics(diagnostics);
    expect(send).toHaveBeenCalledWith(
      PRIORITY_REGISTRY_IPC_CHANNELS.diagnosticsUpdated,
      diagnostics,
    );

    handle.dispose();
    expect(handlers.size).toBe(0);
  });
});
```

---

## 8. End-to-End Windows Manual QA Matrix

Execute all 6 scenarios on Windows 10/11 with Discord Desktop running at standard-user privilege (matching Electron UAC parity):

| # | Scenario | Setup | Expected Pass Criteria |
|---|---|---|---|
| **1** | **Top Priority Over Spotify & Freebuff** | Engine B connected; Priority = `Top Priority`; `Freebuff` added to Demote list; Spotify playing; start *VALORANT* | Emulated *VALORANT* renders at index `0` in mini-profile, full profile popout, and server member list; official game icon renders live (not blank); Live Signal Inspector shows `5/5 Hooked` and `Engine B Synthetic PID`. |
| **2** | **Exclusive Mode** | Switch Priority to `Exclusive` mid-session | Spotify and Freebuff disappear from active self-presence while *VALORANT* and any Discord Custom Status (`type: 4`) remain intact. |
| **3** | **Detectable Game Persistence (Verified)** | Sync Mode = `All Games`; start *CS2* (`win64/cs2.exe`) for 10s, stop session, restart Discord | Inspector reports `Persisted (Verified)`; after restart, **Settings → Activity Settings → Registered Games** lists *Counter-Strike 2* with Verified badge and `"Last played: ..."`. |
| **4** | **Unlisted / `executables: []` Game Persistence** | Sync Mode = `All Games`; start an `executables: []` title (e.g., *Marathon* or custom pack), stop session, restart Discord | Inspector reports `Persisted (Override)`; after restart, the title remains listed under **Settings → Activity Settings → Registered Games**. |
| **5** | **Engine A Native-Only (No Bridge)** | Disconnect Engine B; confirm Vanguard `vgc` is **not** running; start *CS2* for 10s then switch games | Stub stages at `%LOCALAPPDATA%/.../<appId>/game/bin/win64/cs2.exe`; Inspector shows `Engine A Rust Stub PID`; dwell guard keeps stub alive ≥ 8.5s; game registers in Discord without focus stealing. |
| **6** | **Anti-Cheat Safety & Store Degradation** | Trigger `StubSafetyPolicy` (Vanguard `vgc` active) or omit a store export in DevTools test | `dwellGuard.terminateAllImmediately()` kills any lingering stub immediately with zero stubs spawned; omitted store surfaces an amber `Degraded` badge in Live Signal Inspector without throwing inside Discord. |

---

## 9. Final Acceptance Criteria & Mandatory Verification Gate

Phase 6 (and the complete `N7`–`N13` rollout) is complete only when:
- [ ] All newly created TypeScript/TSX modules are `< 300 LOC`, strictly typed, and contain zero `innerHTML` / `dangerouslySetInnerHTML`.
- [ ] No compiled `.exe`, `dist/`, `release/`, `target/`, secrets, or personal `C:\Users\...` paths are staged in Git.
- [ ] Rust sidecar passes `cargo clippy --all-targets -- -D warnings` inside `sidecar/presence-stub-gui`.
- [ ] All 6 manual Windows QA checks pass.
- [ ] The full mandatory verification gate passes 100% green:

```bash
pnpm typecheck
pnpm test
pnpm run release:verify:v4
pnpm run validate:packs
pnpm build
```
