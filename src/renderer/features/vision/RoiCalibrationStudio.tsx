import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, ImagePlus, Save } from 'lucide-react';
import { VisualRoiRuleSchema, type VisualRoiRule } from '@shared/pack-schema';
import { Button } from '@/components/ui/button';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@/components/ui/segmented-control';
import { anchoredToastManager, toastManager } from '@/components/ui/toast';
import { CalibrationStudioV2 } from '@/components/calibration-studio-v2';
import { RoiCanvasEditor } from '@/features/vision/RoiCanvasEditor';
import {
  RoiInspectorPanel,
  type RoiRuleDraft,
} from '@/features/vision/RoiInspectorPanel';
import type { NormalizedRect } from '@/features/vision/roiMath';
import { usePresenceStore } from '@/store/usePresenceStore';
import { useShellStore } from '@/store/useShellStore';

export function RoiCalibrationStudio() {
  const packs = usePresenceStore((s) => s.packs);
  const selectedGameId = useShellStore((s) => s.selectedGameId);
  const setWorkspace = useShellStore((s) => s.setWorkspace);

  const visionPacks = useMemo(() => {
    const clusterD = packs.filter(
      (p) =>
        p.primaryCluster === 'D_PASSIVE_OCR' ||
        (p.detectorConfig?.visualSidecar?.roiRules.length ?? 0) > 0
    );
    return clusterD.length > 0 ? clusterD : packs.slice(0, 12);
  }, [packs]);

  const [targetGameId, setTargetGameId] = useState<string>(
    () => selectedGameId ?? visionPacks[0]?.gameId ?? ''
  );
  const targetPack = useMemo(
    () => packs.find((p) => p.gameId === targetGameId) ?? visionPacks[0] ?? null,
    [packs, targetGameId, visionPacks]
  );

  const [anchorMode, setAnchorMode] = useState<'screen-edge' | 'virtual-16x9'>('virtual-16x9');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [boxes, setBoxes] = useState<RoiRuleDraft[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const saveBtnRef = useRef<HTMLButtonElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!targetPack) return;
    const rules = targetPack.detectorConfig?.visualSidecar?.roiRules ?? [];
    const initial: RoiRuleDraft[] = rules.map((r: VisualRoiRule, i: number) => ({
      id: r.id,
      label: r.id,
      layoutAnchor: r.layoutAnchor,
      rect: r.rectNormalized,
      visible: true,
      color: i % 2 === 0 ? '#38bdf8' : '#22c55e',
      targetActivityId: r.targetActivityId,
      ocrEngine: 'windows-ocr',
      dHashThreshold: r.maxHammingDistance ?? 6,
      regexPattern: Object.values(r.ocrLocalePatterns)[0]?.[0] ?? '',
    }));
    setBoxes(initial);
    setSelectedId(initial[0]?.id ?? null);
  }, [targetPack?.gameId]);

  useEffect(() => {
    return () => {
      if (imageUrl && imageUrl.startsWith('blob:')) {
        URL.revokeObjectURL(imageUrl);
      }
    };
  }, [imageUrl]);

  const handleCaptureFrame = async () => {
    if (!targetPack) return;
    const res = await window.presenceApi?.grabVisionFrame(targetPack.title);
    if (res?.ok && res.dataUrl) {
      setImageUrl(res.dataUrl);
    } else if (res && typeof res === 'object' && 'pngBase64' in res && typeof res.pngBase64 === 'string') {
      setImageUrl(`data:image/png;base64,${res.pngBase64}`);
    } else {
      toastManager.add({
        type: 'info',
        title: 'Sidecar Frame Capture',
        description: 'No live Cluster D game window detected — load a screenshot to calibrate offline.',
      });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setImageUrl(url);
  };

  const handleCreateRect = (rect: NormalizedRect) => {
    const newId = `roi_${boxes.length + 1}`;
    const next: RoiRuleDraft = {
      id: newId,
      label: newId,
      layoutAnchor: anchorMode,
      rect,
      visible: true,
      color: '#38bdf8',
      targetActivityId: targetPack?.activities[0]?.id ?? 'default',
      ocrEngine: 'windows-ocr',
      dHashThreshold: 6,
      regexPattern: '',
    };
    setBoxes((prev) => [...prev, next]);
    setSelectedId(newId);
  };

  const handleSaveOverride = async () => {
    if (!targetPack) return;
    const activeBox = boxes.find((b) => b.id === selectedId) ?? boxes[0];
    if (!activeBox) return;

    const candidate = {
      id: activeBox.label.trim() || activeBox.id,
      targetActivityId: activeBox.targetActivityId,
      layoutAnchor: anchorMode,
      rectNormalized: activeBox.rect,
      maxHammingDistance: activeBox.dHashThreshold,
      ocrLocalePatterns: {
        en: activeBox.regexPattern.trim() ? [activeBox.regexPattern.trim()] : ['.*'],
      },
    };
    const parsed = VisualRoiRuleSchema.safeParse(candidate);
    if (!parsed.success) {
      toastManager.add({
        type: 'error',
        title: 'Invalid ROI Definition',
        description: parsed.error.issues[0]?.message ?? 'Schema validation failed',
      });
      return;
    }

    await window.presenceApi?.saveRoiRule(targetPack.gameId, parsed.data);
    anchoredToastManager.add({
      title: 'Override saved & hot-reloaded',
      description: `%APPDATA%\\packs\\${targetPack.gameId}.json`,
      type: 'success',
      positionerProps: { anchor: saveBtnRef.current ?? undefined, side: 'bottom' },
    });
  };

  return (
    <div data-tour="roi-studio" className="flex h-full min-h-0 flex-col bg-background">
      {/* Top Darkroom Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-2">
          <select
            value={targetPack?.gameId ?? ''}
            onChange={(e) => setTargetGameId(e.target.value)}
            aria-label="Target Cluster D game"
            className="h-8 rounded-md border border-input bg-card px-2.5 text-xs text-foreground"
          >
            {visionPacks.map((p) => (
              <option key={p.gameId} value={p.gameId}>
                {p.title}
              </option>
            ))}
          </select>

          <Button size="xs" variant="outline" onClick={() => void handleCaptureFrame()}>
            <Camera className="size-3.5" strokeWidth={1.75} />
            <span>Capture Live Frame</span>
          </Button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
          <Button
            size="xs"
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus className="size-3.5" strokeWidth={1.75} />
            <span>Load Screenshot</span>
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <SegmentedControl size="sm">
            <SegmentedControlItem
              aria-pressed={anchorMode === 'screen-edge'}
              data-selected={anchorMode === 'screen-edge' ? '' : undefined}
              onClick={() => setAnchorMode('screen-edge')}
            >
              screen-edge
            </SegmentedControlItem>
            <SegmentedControlItem
              aria-pressed={anchorMode === 'virtual-16x9'}
              data-selected={anchorMode === 'virtual-16x9' ? '' : undefined}
              onClick={() => setAnchorMode('virtual-16x9')}
            >
              virtual-16x9
            </SegmentedControlItem>
          </SegmentedControl>

          <Button ref={saveBtnRef} size="xs" variant="default" onClick={() => void handleSaveOverride()}>
            <Save className="size-3.5" strokeWidth={1.75} />
            <span>Save Override</span>
          </Button>

          <Button size="xs" variant="ghost" onClick={() => setWorkspace('stage')}>
            Back to Stage
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <RoiCanvasEditor
          imageUrl={imageUrl}
          anchorMode={anchorMode}
          boxes={boxes}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onUpdateRect={(id, rect) =>
            setBoxes((prev) => prev.map((b) => (b.id === id ? { ...b, rect } : b)))
          }
          onCreateRect={handleCreateRect}
        />

        <RoiInspectorPanel
          gameTitle={targetPack?.title ?? ''}
          boxes={boxes}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onUpdate={(id, patch) =>
            setBoxes((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)))
          }
          onDelete={(id) => setBoxes((prev) => prev.filter((b) => b.id !== id))}
        />
      </div>
      <div className="border-t border-border p-3">
        <CalibrationStudioV2 />
      </div>
    </div>
  );
}
