import { useMemo, useRef, useState } from 'react';
import { Camera, Eye, ImagePlus, Play, Wrench } from 'lucide-react';
import type { VisionTickEvent } from '../../v4/telemetry-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { toastManager } from '@/components/ui/toast';
import { usePresenceStore } from '@/store/usePresenceStore';
import { useShellStore } from '@/store/useShellStore';

type AspectPreset = '16:9' | '16:10' | '21:9';

export function CalibrationStudioV2() {
  const packs = usePresenceStore((s) => s.packs);
  const selectedGameId = useShellStore((s) => s.selectedGameId);
  const setActiveWizard = useShellStore((s) => s.setActiveWizard);

  const [packId, setPackId] = useState<string>(() => selectedGameId ?? packs[0]?.gameId ?? 'valorant');
  const [aspect, setAspect] = useState<AspectPreset>('16:9');
  const [hsvPreview, setHsvPreview] = useState(false);
  const [pngDataUrl, setPngDataUrl] = useState<string | null>(null);
  const [tick, setTick] = useState<VisionTickEvent | null>(null);
  const [testing, setTesting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const activePack = useMemo(
    () => packs.find((p) => p.gameId === packId) ?? packs[0] ?? null,
    [packId, packs]
  );

  const handleCapture = async () => {
    const res = await window.presenceApi?.captureV4CalibrationFrame(activePack?.title);
    if (res?.ok && res.dataUrl) {
      setPngDataUrl(res.dataUrl);
    } else {
      toastManager.add({
        type: 'info',
        title: 'WGC Capture Unavailable',
        description: res?.error ?? 'Load an offline PNG screenshot to test V4 Vision.',
      });
    }
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/png;base64,')) {
        setPngDataUrl(reader.result);
      } else {
        toastManager.add({
          type: 'error',
          title: 'PNG Required',
          description: 'Offline frame testing expects a PNG screenshot.',
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunTest = async () => {
    if (!pngDataUrl) return;
    setTesting(true);
    try {
      const res = await window.presenceApi?.testV4CalibrationPng({
        packId,
        pngBase64: pngDataUrl,
      });
      if (res?.ok && res.tick) {
        setTick(res.tick);
      } else {
        toastManager.add({
          type: 'warning',
          title: 'Sidecar Frame Test',
          description: res?.error ?? 'No tick returned.',
        });
      }
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card/50 p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold">Calibration Studio v2</span>
          <select
            value={packId}
            onChange={(e) => setPackId(e.target.value)}
            aria-label="V4 Calibration Dossier"
            className="h-7 rounded-md border border-input bg-background px-2 text-xs"
          >
            {packs.map((p) => (
              <option key={p.gameId} value={p.gameId}>
                {p.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <SegmentedControl size="sm">
            {(['16:9', '16:10', '21:9'] as AspectPreset[]).map((a) => (
              <SegmentedControlItem
                key={a}
                aria-pressed={aspect === a}
                data-selected={aspect === a ? '' : undefined}
                onClick={() => setAspect(a)}
              >
                {a}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>

          <Button
            size="xs"
            variant={hsvPreview ? 'secondary' : 'outline'}
            onClick={() => setHsvPreview((v) => !v)}
          >
            <Eye className="size-3.5" strokeWidth={1.75} />
            <span>HSV Mask</span>
          </Button>

          <Button size="xs" variant="outline" onClick={() => setActiveWizard('valve-gsi')}>
            <Wrench className="size-3.5" strokeWidth={1.75} />
            <span>1-Click Setup</span>
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="xs" variant="outline" onClick={() => void handleCapture()}>
          <Camera className="size-3.5" strokeWidth={1.75} />
          <span>Capture WGC Frame</span>
        </Button>

        <input ref={fileRef} type="file" accept="image/png" onChange={handleFile} className="hidden" />
        <Button size="xs" variant="outline" onClick={() => fileRef.current?.click()}>
          <ImagePlus className="size-3.5" strokeWidth={1.75} />
          <span>Load PNG</span>
        </Button>

        <Button
          size="xs"
          variant="default"
          disabled={!pngDataUrl || testing}
          onClick={() => void handleRunTest()}
        >
          <Play className="size-3.5" strokeWidth={1.75} />
          <span>{testing ? 'Testing...' : 'Test Frame in Sidecar'}</span>
        </Button>
      </div>

      {pngDataUrl ? (
        <div className="relative overflow-hidden rounded-lg border border-border bg-black">
          <img
            src={pngDataUrl}
            alt="Calibration frame preview"
            className={hsvPreview ? 'max-h-56 w-full object-contain contrast-200 grayscale' : 'max-h-56 w-full object-contain'}
          />
          <Badge variant="outline" size="sm" className="absolute top-2 right-2 bg-background/80 font-mono text-[10px]">
            {aspect}
          </Badge>
        </div>
      ) : null}

      {tick ? (
        <div className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-background/70 p-2.5 md:grid-cols-3">
          <div>
            <div className="mb-1 text-[10px] font-semibold text-muted-foreground uppercase">Anchors</div>
            <pre className="font-mono text-[10px] text-foreground/90">
              {JSON.stringify(tick.anchors, null, 2)}
            </pre>
          </div>
          <div>
            <div className="mb-1 text-[10px] font-semibold text-muted-foreground uppercase">OCR Hits</div>
            <pre className="font-mono text-[10px] text-foreground/90">
              {JSON.stringify(tick.ocr, null, 2)}
            </pre>
          </div>
          <div>
            <div className="mb-1 text-[10px] font-semibold text-muted-foreground uppercase">Emblems (dHash/HSV)</div>
            <pre className="font-mono text-[10px] text-foreground/90">
              {JSON.stringify(tick.emblems, null, 2)}
            </pre>
          </div>
        </div>
      ) : null}
    </div>
  );
}
