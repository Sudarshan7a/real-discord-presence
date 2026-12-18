import { DetectionControlBar } from '@/features/hud/DetectionControlBar';

interface StatusBarSlotProps {
  onOpenSettings?: () => void;
}

export function StatusBarSlot({ onOpenSettings }: StatusBarSlotProps) {
  return (
    <footer data-slot="status-bar-slot" className="shrink-0">
      <DetectionControlBar onOpenSettings={onOpenSettings ?? (() => undefined)} />
    </footer>
  );
}
