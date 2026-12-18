import { useState } from 'react';
import { Eye, EyeOff, FlaskConical, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Slider } from '@/components/ui/slider';
import type { StudioRoiBox } from '@/features/vision/RoiCanvasEditor';
import { clampNormalizedRect, validateRegexPattern } from '@/features/vision/roiMath';
import { cn } from '@/lib/utils';

export interface RoiRuleDraft extends StudioRoiBox {
  targetActivityId: string;
  ocrEngine: 'windows-ocr' | 'rusto-ppocr';
  dHashThreshold: number;
  regexPattern: string;
}

interface RoiInspectorPanelProps {
  gameTitle: string;
  boxes: RoiRuleDraft[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onUpdate: (id: string, patch: Partial<RoiRuleDraft>) => void;
  onDelete: (id: string) => void;
}

export function RoiInspectorPanel({
  gameTitle,
  boxes,
  selectedId,
  onSelect,
  onUpdate,
  onDelete,
}: RoiInspectorPanelProps) {
  const selected = boxes.find((b) => b.id === selectedId) ?? null;
  const [ocrResult, setOcrResult] = useState<{
    text: string;
    matched: boolean;
    latencyMs: number;
    dHashHex: string;
  } | null>(null);
  const [testing, setTesting] = useState(false);

  const regexError = selected ? validateRegexPattern(selected.regexPattern) : null;

  const handleTestLiveOcr = async () => {
    if (!selected) return;
    setTesting(true);
    const t0 = performance.now();
    try {
      const res = await window.presenceApi?.grabVisionFrame(gameTitle);
      const elapsed = performance.now() - t0;
      const sampleText =
        res && typeof res === 'object' && 'ocrText' in res && typeof res.ocrText === 'string'
          ? res.ocrText
          : 'No live OCR text returned (sidecar idle)';
      let matched = false;
      if (!regexError && selected.regexPattern.trim()) {
        matched = new RegExp(selected.regexPattern.trim(), 'i').test(sampleText);
      }
      setOcrResult({
        text: sampleText,
        matched,
        latencyMs: Number(elapsed.toFixed(1)),
        dHashHex:
          res && typeof res === 'object' && 'dHashHex' in res && typeof res.dHashHex === 'string'
            ? res.dHashHex
            : '0x0000000000000000',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-border bg-sidebar">
      <div className="border-b border-border px-3 py-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        ROI Boxes ({boxes.length})
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-3 p-3">
          <div className="flex flex-col gap-1">
            {boxes.map((box) => (
              <div
                key={box.id}
                onClick={() => onSelect(box.id)}
                className={cn(
                  'flex cursor-pointer items-center justify-between rounded-md border px-2.5 py-1.5 text-xs',
                  box.id === selectedId
                    ? 'border-primary/70 bg-primary/10 text-foreground'
                    : 'border-border bg-card/40 text-muted-foreground hover:bg-accent/40'
                )}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: box.color }}
                  />
                  <span className="truncate font-mono text-[11px]">{box.label}</span>
                </div>

                <div className="flex items-center gap-0.5">
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Toggle ROI visibility"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdate(box.id, { visible: !box.visible });
                    }}
                  >
                    {box.visible ? <Eye className="size-3" /> : <EyeOff className="size-3" />}
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Delete ROI"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(box.id);
                    }}
                  >
                    <Trash2 className="size-3 text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          {selected ? (
            <div className="flex flex-col gap-3 border-t border-border pt-3">
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-muted-foreground">ROI ID / Label</label>
                <Input
                  size="sm"
                  value={selected.label}
                  onChange={(e) => onUpdate(selected.id, { label: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(['x', 'y', 'w', 'h'] as const).map((axis) => (
                  <div key={axis} className="flex flex-col gap-1">
                    <label className="font-mono text-[10px] text-muted-foreground uppercase">
                      {axis}
                    </label>
                    <Input
                      size="sm"
                      type="number"
                      step="0.005"
                      min={0}
                      max={1}
                      value={String(selected.rect[axis])}
                      onChange={(e) => {
                        const n = Number.parseFloat(e.target.value);
                        if (!Number.isFinite(n)) return;
                        onUpdate(selected.id, {
                          rect: clampNormalizedRect({ ...selected.rect, [axis]: n }),
                        });
                      }}
                      className="font-mono tabular-nums"
                    />
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-muted-foreground">dHash Max Hamming</span>
                  <span className="font-mono tabular-nums text-foreground">
                    {selected.dHashThreshold}
                  </span>
                </div>
                <Slider
                  min={0}
                  max={64}
                  value={selected.dHashThreshold}
                  onValueChange={(val) => {
                    const n = Array.isArray(val) ? val[0] : val;
                    if (typeof n === 'number') onUpdate(selected.id, { dHashThreshold: n });
                  }}
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-muted-foreground">
                  OCR Regex Pattern
                </label>
                <Input
                  size="sm"
                  value={selected.regexPattern}
                  onChange={(e) => onUpdate(selected.id, { regexPattern: e.target.value })}
                  placeholder="Stygian Onslaught|Spiral Abyss"
                  aria-invalid={Boolean(regexError) || undefined}
                  className="font-mono text-xs"
                />
                {regexError ? <p className="text-[11px] text-destructive">{regexError}</p> : null}
              </div>

              <Button
                size="sm"
                variant="secondary"
                disabled={testing || Boolean(regexError)}
                onClick={() => void handleTestLiveOcr()}
              >
                <FlaskConical className="size-3.5" strokeWidth={1.75} />
                <span>{testing ? 'Testing OCR...' : 'Test Live OCR'}</span>
              </Button>

              {ocrResult ? (
                <div className="flex flex-col gap-1.5 rounded-md border border-border bg-background p-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <Badge variant={ocrResult.matched ? 'success' : 'warning'} size="sm">
                      {ocrResult.matched ? 'Regex Matched' : 'No Regex Match'}
                    </Badge>
                    <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                      {ocrResult.latencyMs} ms
                    </span>
                  </div>
                  <pre className="max-h-24 overflow-auto font-mono text-[11px] whitespace-pre-wrap text-foreground select-text">
                    {ocrResult.text}
                  </pre>
                  <div className="font-mono text-[10px] text-muted-foreground">
                    dHash: {ocrResult.dHashHex}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </ScrollArea>
    </aside>
  );
}
