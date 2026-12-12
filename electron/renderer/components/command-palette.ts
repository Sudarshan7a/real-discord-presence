import type { RendererStore } from '../state/store';
import { animateModalOpen } from '../utils/motion';

interface PaletteItem {
  id: string;
  label: string;
  hint: string;
  run: () => void | Promise<void>;
}

export function mountCommandPalette(
  store: RendererStore,
  callbacks: { onOpenAddModal: () => void }
): { open: () => void } {
  const backdrop = document.getElementById('modal-palette') as HTMLElement;
  const dialog = document.getElementById('modal-palette-dialog') as HTMLElement;
  const input = document.getElementById('input-palette-query') as HTMLInputElement;
  const list = document.getElementById('palette-results') as HTMLElement;

  let items: PaletteItem[] = [];
  let selectedIdx = 0;

  function buildItems(query: string): PaletteItem[] {
    const q = query.trim().toLowerCase();
    const out: PaletteItem[] = [];

    for (const g of store.games) {
      if (!q || g.name.toLowerCase().includes(q)) {
        out.push({
          id: `game:${g.id}`,
          label: `Launch ${g.name}`,
          hint: g.clientId ? 'Switch & Turn On' : 'Select',
          run: async () => {
            store.selectGame(g.id);
            if (g.clientId) {
              await window.presenceApi.turnOn({ gameId: g.id });
            }
          },
        });
      }
    }

    const actions: PaletteItem[] = [
      {
        id: 'act:afk',
        label: 'Toggle AFK Mode',
        hint: 'Action',
        run: () => window.presenceApi.toggleAfk().then(() => undefined),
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

    for (const act of actions) {
      if (!q || act.label.toLowerCase().includes(q)) {
        out.push(act);
      }
    }

    return out.slice(0, 12);
  }

  function render(): void {
    list.textContent = '';
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'muted-small';
      empty.textContent = 'No matching games or commands.';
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

      row.appendChild(label);
      row.appendChild(hint);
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
