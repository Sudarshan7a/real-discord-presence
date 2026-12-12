import type { RendererStore } from '../state/store';
import { ICONS, renderIconButtonContent } from '../utils/icons';

export function mountDiagnosticsDrawer(store: RendererStore): void {
  const libSlot = document.getElementById('v26-library-slot');
  const diagSlot = document.getElementById('v26-diagnostics-slot');

  if (libSlot) {
    const row = document.createElement('div');
    row.className = 'tool-buttons';

    const exportGameBtn = document.createElement('button');
    exportGameBtn.type = 'button';
    exportGameBtn.className = 'btn btn-ghost btn-sm';
    renderIconButtonContent(exportGameBtn, ICONS.Download, 'Export Game', 13);

    const importCrpBtn = document.createElement('button');
    importCrpBtn.type = 'button';
    importCrpBtn.className = 'btn btn-ghost btn-sm';
    renderIconButtonContent(importCrpBtn, ICONS.Upload, 'Import .crp', 13);

    const crpStatus = document.createElement('div');
    crpStatus.className = 'muted-small hidden';

    exportGameBtn.addEventListener('click', async () => {
      const game = store.getSelectedGame();
      if (!game) return;
      await window.presenceApi.exportGamePack(game.id);
    });

    importCrpBtn.addEventListener('click', async () => {
      const res = await window.presenceApi.importCrp();
      if (res.imported && res.game) {
        crpStatus.classList.add('hidden');
        store.setGames(await window.presenceApi.getGames(true));
        store.selectGame(res.game.id);
      } else if (res.error) {
        crpStatus.textContent = res.error;
        crpStatus.classList.remove('hidden');
      }
    });

    row.append(exportGameBtn, importCrpBtn);
    libSlot.append(row, crpStatus);
  }

  if (!diagSlot) return;

  const details = document.createElement('details');
  details.className = 'accordion';
  const summary = document.createElement('summary');
  summary.textContent = 'IPC Inspector & Debug Bundle';

  const body = document.createElement('div');
  body.className = 'diag-body';

  const preflight = document.createElement('div');
  preflight.className = 'muted-small';

  const btnRow = document.createElement('div');
  btnRow.className = 'tool-buttons';
  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'btn btn-secondary btn-sm';
  renderIconButtonContent(copyBtn, ICONS.Copy, 'Copy Bundle', 13);

  const logsFolderBtn = document.createElement('button');
  logsFolderBtn.type = 'button';
  logsFolderBtn.className = 'btn btn-ghost btn-sm';
  renderIconButtonContent(logsFolderBtn, ICONS.FolderOpen, 'Logs Folder', 13);

  btnRow.append(copyBtn, logsFolderBtn);

  const traceList = document.createElement('div');
  traceList.className = 'log-box';

  body.append(preflight, btnRow, traceList);
  details.append(summary, body);
  diagSlot.appendChild(details);

  copyBtn.addEventListener('click', async () => {
    await window.presenceApi.copyDebugBundle();
    renderIconButtonContent(copyBtn, ICONS.Check, 'Copied!', 13);
    window.setTimeout(() => {
      renderIconButtonContent(copyBtn, ICONS.Copy, 'Copy Bundle', 13);
    }, 2000);
  });

  logsFolderBtn.addEventListener('click', () => {
    void window.presenceApi.openLogsFolder();
  });

  async function renderTrace(): Promise<void> {
    const s = store.session;
    const cat = store.catalogStatus;
    preflight.textContent =
      `Pipe: ${s && s.pipeIndex >= 0 ? `discord-ipc-${s.pipeIndex}` : 'Disconnected'} | ` +
      `ACK: ${s?.lastAckMs != null ? `${s.lastAckMs}ms` : '—'} | ` +
      `Catalog: ${cat?.totalGames ?? 0}`;

    const frames = await window.presenceApi.getIpcTrace();
    traceList.textContent = '';
    if (frames.length === 0) {
      const empty = document.createElement('div');
      empty.textContent = 'No IPC frames recorded yet.';
      traceList.appendChild(empty);
      return;
    }

    for (const f of [...frames].reverse()) {
      const item = document.createElement('details');
      const head = document.createElement('summary');
      const time = new Date(f.at).toLocaleTimeString([], { hour12: false });
      const tag = f.cmd ?? f.evt ?? `OP${f.opcode}`;
      head.textContent = `[${time}] ${f.direction.toUpperCase()} ${tag}`;

      const pre = document.createElement('pre');
      pre.style.margin = '4px 0 0';
      pre.style.whiteSpace = 'pre-wrap';
      pre.textContent = JSON.stringify(f.payload, null, 2);

      item.append(head, pre);
      traceList.appendChild(item);
    }
  }

  details.addEventListener('toggle', () => {
    if (details.open) void renderTrace();
  });

  store.subscribe((topics) => {
    if ((topics.has('session') || topics.has('catalog')) && details.open) {
      void renderTrace();
    }
  });
}
