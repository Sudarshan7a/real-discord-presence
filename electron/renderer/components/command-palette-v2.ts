import { rankCompoundPaletteQueries } from '../../../src/core/pack-palette-matcher';
import type { RendererStore } from '../state/store';
import { animateModalOpen } from '../utils/motion';

interface PaletteActionItem {
  id: string;
  label: string;
  hint: string;
  run: () => void | Promise<void>;
}

export function mountCommandPaletteV2(
  store: RendererStore,
  callbacks: { onOpenAddModal: () => void }
): { open: () => void } {
  const backdrop = document.getElementById('modal-palette') as HTMLElement;
  const dialog = document.getElementById('modal-palette-dialog') as HTMLElement;
  const input = document.getElementById('input-palette-query') as HTMLInputElement;
  const list = document.getElementById('palette-results') as HTMLElement;

  let items: PaletteActionItem[] = [];
  let selectedIdx = 0;

  if (input) {
    input.placeholder = 'Search "genshin stygian dire", "val lotus", games, or commands...';
  }

  function buildInstantActions(q: string): PaletteActionItem[] {
    const manualLocked = store.arbitrator?.manualLocked ?? false;
    const yielding = store.arbitrator?.yieldingToNative ?? false;

    const actions: PaletteActionItem[] = [
      {
        id: 'act:manual-lock',
        label: manualLocked ? 'Unlock Manual Override' : 'Toggle Manual Lock (Priority 0)',
        hint: manualLocked ? 'Locked' : 'Action',
        run: () => window.presenceApi.setManualLock(!manualLocked).then((snap) => store.setArbitrator(snap)),
      },
      {
        id: 'act:yield-native',
        label: yielding ? 'Disable Yield to Native RPC' : 'Yield to Native Discord RPC',
        hint: yielding ? 'Yielding' : 'Action',
        run: () => window.presenceApi.setYieldToNative(!yielding).then((snap) => store.setArbitrator(snap)),
      },
      {
        id: 'act:afk',
        label: 'Toggle AFK Mode',
        hint: 'Action',
        run: () => window.presenceApi.toggleAfk().then(() => undefined),
      },
      {
        id: 'act:mini-mode',
        label: 'Open Companion Mini-Mode (360x210)',
        hint: 'Window',
        run: () => {
          window.dispatchEvent(new CustomEvent('v3:toggle-mini-mode'));
        },
      },
      {
        id: 'act:grid-view',
        label: store.libraryViewMode === 'grid' ? 'Switch to Sidebar Rail' : 'Open Cover-Art Game Grid',
        hint: 'View',
        run: () => store.setLibraryViewMode(store.libraryViewMode === 'grid' ? 'sidebar' : 'grid'),
      },
      {
        id: 'act:off',
        label: 'Turn Off Presence',
        hint: 'Action',
        run: () => window.presenceApi.turnOff().then(() => undefined),
      },
      {
        id: 'act:add',
        label: 'Add New Game...',
        hint: 'Modal',
        run: () => callbacks.onOpenAddModal(),
      },
    ];

    return q ? actions.filter((a) => a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q)) : actions;
  }

  function buildItems(rawQuery: string): PaletteActionItem[] {
    const q = rawQuery.trim().toLowerCase();
    const out: PaletteActionItem[] = [];

    if (q && store.packs.length > 0) {
      const compoundHits = rankCompoundPaletteQueries(q, store.packs, 8);
      for (const hit of compoundHits) {
        out.push({
          id: `pack:${hit.pack.gameId}:${hit.activityId}`,
          label: `${hit.pack.title} — ${hit.subtitle}`,
          hint: 'Stage & Launch',
          run: async () => {
            const saved = await window.presenceApi.selectPackIntoLibrary(hit.pack.gameId);
            store.setGames(await window.presenceApi.getGames(true));
            store.setLibraryViewMode('sidebar');
            store.selectGame(saved.id);
            store.selectedPackActivityId = hit.activityId;
            store.packSlotOverrides = { ...hit.slotOverrides };
            const res = await window.presenceApi.composePackActivity({
              gameId: hit.pack.gameId,
              activityId: hit.activityId,
              slotOverrides: hit.slotOverrides,
            });
            if (res) {
              store.packSlotOverrides = res.resolvedSlots;
              store.updateDraft({
                presetId: hit.activityId,
                activityType: res.payload.type,
                statusDisplayType: res.payload.status_display_type ?? 0,
                details: res.payload.details ?? '',
                state: res.payload.state ?? '',
                partyEnabled: Boolean(res.payload.party?.size),
                partyCur: res.payload.party?.size[0] ?? 1,
                partyMax: res.payload.party?.size[1] ?? 4,
              });
              await window.presenceApi.turnOn({
                gameId: saved.id,
                presetId: hit.activityId,
                details: res.payload.details ?? '',
                state: res.payload.state ?? '',
                activityType: res.payload.type,
                statusDisplayType: res.payload.status_display_type ?? 0,
                partySize: res.payload.party?.size,
              });
            }
          },
        });
      }
    }

    for (const g of store.games) {
      if (!q || g.name.toLowerCase().includes(q)) {
        if (!out.some((i) => i.label.startsWith(`${g.name} `))) {
          out.push({
            id: `game:${g.id}`,
            label: `Launch ${g.name}`,
            hint: g.clientId ? 'Switch & Turn On' : 'Select',
            run: async () => {
              store.setLibraryViewMode('sidebar');
              store.selectGame(g.id);
              if (g.clientId) await window.presenceApi.turnOn({ gameId: g.id });
            },
          });
        }
      }
    }

    out.push(...buildInstantActions(q));
    return out.slice(0, 14);
  }

  function render(): void {
    list.textContent = '';
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'muted-small';
      empty.textContent = 'No matching games, stages, or commands.';
      list.appendChild(empty);
      return;
    }

    items.forEach((item, idx) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `palette-row${idx === selectedIdx ? ' active' : ''}`;

      const label = document.createElement('span');
      label.textContent = item.label;
      const hint = document.createElement('span');
      hint.className = 'muted-small';
      hint.textContent = item.hint;

      row.append(label, hint);
      row.addEventListener('click', () => void execute(idx));
      list.appendChild(row);
    });
  }

  async function execute(idx: number): Promise<void> {
    const item = items[idx];
    close();
    if (item) await item.run();
  }

  function open(): void {
    input.value = '';
    items = buildItems('');
    selectedIdx = 0;
    render();
    backdrop.classList.remove('hidden');
    animateModalOpen(dialog);
    input.focus();
  }

  function close(): void {
    backdrop.classList.add('hidden');
  }

  input.addEventListener('input', () => {
    items = buildItems(input.value);
    selectedIdx = 0;
    render();
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      selectedIdx = items.length > 0 ? (selectedIdx + 1) % items.length : 0;
      render();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selectedIdx = items.length > 0 ? (selectedIdx - 1 + items.length) % items.length : 0;
      render();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void execute(selectedIdx);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (backdrop.classList.contains('hidden')) open();
      else close();
    }
  });

  return { open };
}
