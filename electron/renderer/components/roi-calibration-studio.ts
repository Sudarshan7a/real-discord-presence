import type { RendererStore } from '../state/store';
import type { VisionSidecarStatus, VisualRoiRule } from '../types';
import { ICONS, makeIcon } from '../utils/icons';

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

export function mountRoiCalibrationStudio(store: RendererStore): void {
  const hostEl = document.getElementById('v3-roi-studio-slot') as HTMLElement;
  if (!hostEl) return;

  let sidecarStatus: VisionSidecarStatus | null = null;
  let loadedImg: HTMLImageElement | null = null;
  let anchor: 'screen-edge' | 'virtual-16x9' = 'virtual-16x9';
  let rect = { x: 0.32, y: 0.04, w: 0.36, h: 0.09 };
  let targetActivityId = '';
  let localePatternsText = 'Spiral Abyss, Floor 12';
  let statusNote = '';
  let dragging = false;
  let dragStart = { x: 0, y: 0 };

  void window.presenceApi
    .getVisionStatus()
    .then((s) => {
      sidecarStatus = s;
      render();
    })
    .catch(() => {});

  function drawCanvas(canvas: HTMLCanvasElement): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (loadedImg) {
      ctx.drawImage(loadedImg, 0, 0, canvas.width, canvas.height);
    } else {
      ctx.fillStyle = '#0b0d11';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#636a78';
      ctx.font = '12px sans-serif';
      ctx.fillText('Load a screenshot or Grab Frame to draw HUD ROI box', 16, canvas.height / 2);
    }

    const px = rect.x * canvas.width;
    const py = rect.y * canvas.height;
    const pw = rect.w * canvas.width;
    const ph = rect.h * canvas.height;

    ctx.strokeStyle = '#5865f2';
    ctx.lineWidth = 2;
    ctx.strokeRect(px, py, pw, ph);
    ctx.fillStyle = 'rgba(88, 101, 242, 0.22)';
    ctx.fillRect(px, py, pw, ph);
  }

  function render(): void {
    const pack = store.getSelectedPack();
    hostEl.textContent = '';

    const details = document.createElement('details');
    details.className = 'panel-card collapsible-card';

    const summary = document.createElement('summary');
    summary.className = 'collapsible-summary roi-summary-row';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = 'Visual ROI Calibration Studio (Cluster D)';
    const badge = document.createElement('span');
    badge.className = `cluster-pill ${sidecarStatus?.installed ? 'roi-installed' : 'roi-missing'}`;
    badge.textContent = sidecarStatus?.installed
      ? 'Sidecar Ready'
      : 'Vision Sidecar Not Installed (Optional)';
    summary.append(titleSpan, badge);
    details.appendChild(summary);

    const body = document.createElement('div');
    body.className = 'collapsible-body roi-studio-body';

    const dxBanner = document.createElement('div');
    dxBanner.className = 'roi-dx11-banner';
    dxBanner.appendChild(makeIcon(ICONS.AlertTriangle, 14));
    const dxTxt = document.createElement('span');
    dxTxt.textContent =
      'Legacy DX11 Exclusive Fullscreen may return black capture frames — use Borderless Windowed or DX12/Vulkan flip-model.';
    dxBanner.appendChild(dxTxt);
    body.appendChild(dxBanner);

    const toolbar = document.createElement('div');
    toolbar.className = 'roi-toolbar';

    const fileLabel = document.createElement('label');
    fileLabel.className = 'btn btn-ghost btn-sm';
    fileLabel.textContent = 'Load Screenshot';
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/png,image/jpeg,image/webp';
    fileInput.className = 'hidden';
    fileInput.addEventListener('change', () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          loadedImg = img;
          statusNote = `Loaded ${img.width}x${img.height} screenshot.`;
          render();
          details.open = true;
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(f);
    });
    fileLabel.appendChild(fileInput);

    const grabBtn = document.createElement('button');
    grabBtn.type = 'button';
    grabBtn.className = 'btn btn-secondary btn-sm';
    grabBtn.textContent = 'Grab Frame';
    grabBtn.disabled = !sidecarStatus?.installed;
    grabBtn.addEventListener('click', async () => {
      const res = await window.presenceApi.grabVisionFrame(pack?.title);
      if (res.ok && res.dataUrl) {
        const img = new Image();
        img.onload = () => {
          loadedImg = img;
          statusNote = `Captured ${res.width ?? img.width}x${res.height ?? img.height} frame.`;
          render();
          details.open = true;
        };
        img.src = res.dataUrl;
      } else {
        statusNote = res.error ?? 'Unable to capture frame.';
        render();
        details.open = true;
      }
    });

    const anchorSel = document.createElement('select');
    anchorSel.innerHTML = '';
    const optV = document.createElement('option');
    optV.value = 'virtual-16x9';
    optV.textContent = 'Anchor: virtual-16x9';
    optV.selected = anchor === 'virtual-16x9';
    const optE = document.createElement('option');
    optE.value = 'screen-edge';
    optE.textContent = 'Anchor: screen-edge';
    optE.selected = anchor === 'screen-edge';
    anchorSel.append(optV, optE);
    anchorSel.addEventListener('change', () => {
      anchor = anchorSel.value === 'screen-edge' ? 'screen-edge' : 'virtual-16x9';
    });

    toolbar.append(fileLabel, grabBtn, anchorSel);
    body.appendChild(toolbar);

    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 270;
    canvas.className = 'roi-canvas';
    drawCanvas(canvas);

    const toCanvasCoords = (ev: MouseEvent) => {
      const bounds = canvas.getBoundingClientRect();
      return {
        x: ((ev.clientX - bounds.left) / Math.max(1, bounds.width)) * canvas.width,
        y: ((ev.clientY - bounds.top) / Math.max(1, bounds.height)) * canvas.height,
      };
    };

    canvas.addEventListener('mousedown', (ev) => {
      dragging = true;
      dragStart = toCanvasCoords(ev);
    });
    canvas.addEventListener('mousemove', (ev) => {
      if (!dragging) return;
      const cur = toCanvasCoords(ev);
      const x1 = Math.max(0, Math.min(canvas.width, Math.min(dragStart.x, cur.x)));
      const y1 = Math.max(0, Math.min(canvas.height, Math.min(dragStart.y, cur.y)));
      const x2 = Math.max(0, Math.min(canvas.width, Math.max(dragStart.x, cur.x)));
      const y2 = Math.max(0, Math.min(canvas.height, Math.max(dragStart.y, cur.y)));
      rect = {
        x: round4(x1 / canvas.width),
        y: round4(y1 / canvas.height),
        w: round4(Math.max(0.02, (x2 - x1) / canvas.width)),
        h: round4(Math.max(0.02, (y2 - y1) / canvas.height)),
      };
      drawCanvas(canvas);
      coordsEl.textContent = `ROI [x:${rect.x}, y:${rect.y}, w:${rect.w}, h:${rect.h}]`;
    });
    window.addEventListener('mouseup', () => {
      dragging = false;
    });
    body.appendChild(canvas);

    const coordsEl = document.createElement('div');
    coordsEl.className = 'mono-muted tabular';
    coordsEl.textContent = `ROI [x:${rect.x}, y:${rect.y}, w:${rect.w}, h:${rect.h}]`;
    body.appendChild(coordsEl);

    const form = document.createElement('div');
    form.className = 'form-grid';

    const actSel = document.createElement('select');
    if (pack) {
      for (const act of pack.activities) {
        const opt = document.createElement('option');
        opt.value = act.id;
        opt.textContent = `Target: ${act.label}`;
        opt.selected = (targetActivityId || pack.activities[0]?.id) === act.id;
        actSel.appendChild(opt);
      }
      if (!targetActivityId) targetActivityId = pack.activities[0]?.id ?? '';
    } else {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Select a V3 Pack first';
      actSel.appendChild(opt);
    }
    actSel.addEventListener('change', () => {
      targetActivityId = actSel.value;
    });

    const patInput = document.createElement('input');
    patInput.type = 'text';
    patInput.placeholder = 'OCR keywords (comma-separated)';
    patInput.value = localePatternsText;
    patInput.addEventListener('input', () => {
      localePatternsText = patInput.value;
    });
    form.append(actSel, patInput);
    body.appendChild(form);

    const footer = document.createElement('div');
    footer.className = 'card-footer-row';
    const noteEl = document.createElement('span');
    noteEl.className = 'muted-small';
    noteEl.textContent = statusNote || 'Draw a box over the HUD mode banner, then save.';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn-primary btn-sm';
    saveBtn.textContent = 'Save ROI Override';
    saveBtn.disabled = !pack || !targetActivityId;
    saveBtn.addEventListener('click', async () => {
      if (!pack || !targetActivityId) return;
      const keywords = localePatternsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const rule: VisualRoiRule = {
        id: `${pack.gameId}-custom-${targetActivityId}`,
        targetActivityId,
        layoutAnchor: anchor,
        rectNormalized: rect,
        maxHammingDistance: 2,
        ocrLocalePatterns: { en: keywords.length > 0 ? keywords : [pack.title] },
      };
      const out = await window.presenceApi.saveRoiRule(pack.gameId, rule);
      statusNote = `Saved ROI override -> ${out.savedPath}`;
      noteEl.textContent = statusNote;
    });

    footer.append(noteEl, saveBtn);
    body.appendChild(footer);

    details.appendChild(body);
    hostEl.appendChild(details);
  }

  store.subscribe((topics) => {
    if (topics.has('selection') || topics.has('packs')) {
      targetActivityId = '';
      render();
    }
  });
}
