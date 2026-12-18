import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clampNormalizedRect,
  computeVirtual16x9Bounds,
  getRoiHandles,
  type NormalizedRect,
  normalizedToPixelRect,
  nudgeRect,
  type PixelBounds,
  pixelToNormalizedRect,
} from '@/features/vision/roiMath';

export interface StudioRoiBox {
  id: string;
  label: string;
  layoutAnchor: 'screen-edge' | 'virtual-16x9';
  rect: NormalizedRect;
  visible: boolean;
  color: string;
}

interface RoiCanvasEditorProps {
  imageUrl: string | null;
  anchorMode: 'screen-edge' | 'virtual-16x9';
  boxes: StudioRoiBox[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onUpdateRect: (id: string, rect: NormalizedRect) => void;
  onCreateRect: (rect: NormalizedRect) => void;
}

type DragMode =
  | { type: 'create'; startX: number; startY: number }
  | { type: 'move'; id: string; offsetX: number; offsetY: number }
  | { type: 'resize'; id: string; handleIdx: number; orig: PixelBounds };

export function RoiCanvasEditor({
  imageUrl,
  anchorMode,
  boxes,
  selectedId,
  onSelect,
  onUpdateRect,
  onCreateRect,
}: RoiCanvasEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [frameSize, setFrameSize] = useState<{ w: number; h: number }>({ w: 1920, h: 1080 });
  const [drag, setDrag] = useState<DragMode | null>(null);
  const [draftRect, setDraftRect] = useState<PixelBounds | null>(null);

  useEffect(() => {
    if (!imageUrl) {
      imgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setFrameSize({ w: img.naturalWidth || 1920, h: img.naturalHeight || 1080 });
    };
    img.src = imageUrl;
  }, [imageUrl]);

  const getActiveBounds = useCallback(
    (w: number, h: number): PixelBounds =>
      anchorMode === 'virtual-16x9' ? computeVirtual16x9Bounds(w, h) : { x: 0, y: 0, w, h },
    [anchorMode]
  );

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const rect = container.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.max(320, Math.floor(rect.width));
    const ch = Math.max(220, Math.floor(rect.height));
    if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
      canvas.width = Math.floor(cw * dpr);
      canvas.height = Math.floor(ch * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    const scale = Math.min(cw / frameSize.w, ch / frameSize.h);
    const drawW = frameSize.w * scale;
    const drawH = frameSize.h * scale;
    const ox = (cw - drawW) / 2;
    const oy = (ch - drawH) / 2;

    if (imgRef.current) {
      ctx.drawImage(imgRef.current, ox, oy, drawW, drawH);
    } else {
      ctx.fillStyle = '#0d0f13';
      ctx.fillRect(ox, oy, drawW, drawH);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.strokeRect(ox, oy, drawW, drawH);
    }

    if (anchorMode === 'virtual-16x9') {
      const v = computeVirtual16x9Bounds(drawW, drawH);
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ox + v.x, oy + v.y, v.w, v.h);
      ctx.restore();
    }

    const bounds = getActiveBounds(drawW, drawH);
    for (const box of boxes) {
      if (!box.visible) continue;
      const px = normalizedToPixelRect(box.rect, bounds);
      const x = ox + px.x;
      const y = oy + px.y;
      const isSel = box.id === selectedId;
      ctx.strokeStyle = isSel ? '#38bdf8' : box.color;
      ctx.lineWidth = isSel ? 2 : 1.25;
      ctx.fillStyle = isSel ? 'rgba(56, 189, 248, 0.14)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(x, y, px.w, px.h);
      ctx.strokeRect(x, y, px.w, px.h);

      if (isSel) {
        ctx.fillStyle = '#38bdf8';
        for (const [hx, hy] of getRoiHandles({ x, y, w: px.w, h: px.h })) {
          ctx.fillRect(hx - 4, hy - 4, 8, 8);
        }
      }
    }

    if (draftRect) {
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(draftRect.x, draftRect.y, draftRect.w, draftRect.h);
    }
  }, [anchorMode, boxes, draftRect, frameSize, getActiveBounds, selectedId]);

  useEffect(() => {
    draw();
  }, [draw]);

  const toCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, cw: r.width, ch: r.height };
  };

  const getFrameLayout = (cw: number, ch: number) => {
    const scale = Math.min(cw / frameSize.w, ch / frameSize.h);
    const drawW = frameSize.w * scale;
    const drawH = frameSize.h * scale;
    return { ox: (cw - drawW) / 2, oy: (ch - drawH) / 2, drawW, drawH };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y, cw, ch } = toCanvasPoint(e);
    const { ox, oy, drawW, drawH } = getFrameLayout(cw, ch);
    const bounds = getActiveBounds(drawW, drawH);

    if (selectedId) {
      const sel = boxes.find((b) => b.id === selectedId);
      if (sel) {
        const px = normalizedToPixelRect(sel.rect, bounds);
        const abs = { x: ox + px.x, y: oy + px.y, w: px.w, h: px.h };
        const handles = getRoiHandles(abs);
        const hIdx = handles.findIndex(([hx, hy]) => Math.abs(hx - x) <= 6 && Math.abs(hy - y) <= 6);
        if (hIdx >= 0) {
          setDrag({ type: 'resize', id: sel.id, handleIdx: hIdx, orig: abs });
          return;
        }
      }
    }

    const hit = boxes.find((b) => {
      if (!b.visible) return false;
      const px = normalizedToPixelRect(b.rect, bounds);
      return x >= ox + px.x && x <= ox + px.x + px.w && y >= oy + px.y && y <= oy + px.y + px.h;
    });
    if (hit) {
      onSelect(hit.id);
      const px = normalizedToPixelRect(hit.rect, bounds);
      setDrag({ type: 'move', id: hit.id, offsetX: x - (ox + px.x), offsetY: y - (oy + px.y) });
      return;
    }

    setDrag({ type: 'create', startX: x, startY: y });
    setDraftRect({ x, y, w: 0, h: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drag) return;
    const { x, y, cw, ch } = toCanvasPoint(e);
    const { ox, oy, drawW, drawH } = getFrameLayout(cw, ch);
    const bounds = getActiveBounds(drawW, drawH);

    if (drag.type === 'create') {
      setDraftRect({
        x: Math.min(drag.startX, x),
        y: Math.min(drag.startY, y),
        w: Math.abs(x - drag.startX),
        h: Math.abs(y - drag.startY),
      });
      return;
    }

    const target = boxes.find((b) => b.id === drag.id);
    if (!target) return;

    if (drag.type === 'move') {
      const px = normalizedToPixelRect(target.rect, bounds);
      const next = pixelToNormalizedRect(
        { x: x - drag.offsetX - ox, y: y - drag.offsetY - oy, w: px.w, h: px.h },
        bounds
      );
      onUpdateRect(target.id, next);
      return;
    }

    const o = drag.orig;
    let nx = o.x;
    let ny = o.y;
    let nw = o.w;
    let nh = o.h;
    if ([0, 6, 7].includes(drag.handleIdx)) {
      nw = Math.max(12, o.x + o.w - x);
      nx = o.x + o.w - nw;
    }
    if ([2, 3, 4].includes(drag.handleIdx)) nw = Math.max(12, x - o.x);
    if ([0, 1, 2].includes(drag.handleIdx)) {
      nh = Math.max(12, o.y + o.h - y);
      ny = o.y + o.h - nh;
    }
    if ([4, 5, 6].includes(drag.handleIdx)) nh = Math.max(12, y - o.y);

    onUpdateRect(
      target.id,
      clampNormalizedRect(pixelToNormalizedRect({ x: nx - ox, y: ny - oy, w: nw, h: nh }, bounds))
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drag?.type === 'create' && draftRect && draftRect.w > 10 && draftRect.h > 10) {
      const { cw, ch } = toCanvasPoint(e);
      const { ox, oy, drawW, drawH } = getFrameLayout(cw, ch);
      const bounds = getActiveBounds(drawW, drawH);
      onCreateRect(
        pixelToNormalizedRect(
          { x: draftRect.x - ox, y: draftRect.y - oy, w: draftRect.w, h: draftRect.h },
          bounds
        )
      );
    }
    setDrag(null);
    setDraftRect(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const sel = boxes.find((b) => b.id === selectedId);
    if (!sel) return;
    const step = e.shiftKey ? 10 : 1;
    const bounds = getActiveBounds(frameSize.w, frameSize.h);
    if (e.key === 'ArrowLeft') { e.preventDefault(); onUpdateRect(sel.id, nudgeRect(sel.rect, -step, 0, bounds)); }
    if (e.key === 'ArrowRight') { e.preventDefault(); onUpdateRect(sel.id, nudgeRect(sel.rect, step, 0, bounds)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); onUpdateRect(sel.id, nudgeRect(sel.rect, 0, -step, bounds)); }
    if (e.key === 'ArrowDown') { e.preventDefault(); onUpdateRect(sel.id, nudgeRect(sel.rect, 0, step, bounds)); }
  };

  const selectedBox = boxes.find((b) => b.id === selectedId) ?? null;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black/60 focus:outline-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="size-full cursor-crosshair"
      />
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-md border border-border/80 bg-background/85 px-2.5 py-1 font-mono text-[11px] text-foreground tabular-nums backdrop-blur-sm">
        Frame: {frameSize.w}×{frameSize.h}
        {selectedBox
          ? ` · X: ${selectedBox.rect.x.toFixed(3)} Y: ${selectedBox.rect.y.toFixed(3)} W: ${selectedBox.rect.w.toFixed(3)} H: ${selectedBox.rect.h.toFixed(3)}`
          : ' · Drag to draw ROI box'}
      </div>
    </div>
  );
}
