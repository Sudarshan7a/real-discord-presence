import { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip';
import { usePresenceStore } from '@/store/usePresenceStore';

interface VisionStatusSummary {
  state: string;
  activeGameId: string | null;
  lastError: string | null;
}

export function VisionSidecarPill() {
  const cluster = usePresenceStore((s) => s.activePresence.cluster);
  const [status, setStatus] = useState<VisionStatusSummary>({
    state: 'idle',
    activeGameId: null,
    lastError: null,
  });

  useEffect(() => {
    let mounted = true;
    const poll = async () => {
      try {
        const res = await window.presenceApi?.getVisionStatus();
        if (mounted && res && typeof res === 'object') {
          const obj = res as unknown as Record<string, unknown>;
          setStatus({
            state: typeof obj.state === 'string' ? obj.state : 'idle',
            activeGameId: typeof obj.activeGameId === 'string' ? obj.activeGameId : null,
            lastError: typeof obj.lastError === 'string' ? obj.lastError : null,
          });
        }
      } catch {
        // ignore
      }
    };
    void poll();
    const id = window.setInterval(poll, 5000);
    return () => {
      mounted = false;
      window.clearInterval(id);
    };
  }, [cluster]);

  const isActive = status.state === 'running' || cluster === 'D';
  const label = status.lastError
    ? 'Vision: Backoff'
    : isActive
      ? 'Vision: 0.25 Hz'
      : 'Vision: Idle (0 MB)';

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Badge
            variant="outline"
            size="sm"
            data-slot="vision-sidecar-pill"
            className="gap-1 font-mono text-[10px] tabular-nums"
          />
        }
      >
        <Eye
          className={isActive ? 'size-3 text-cluster-d' : 'size-3 text-muted-foreground'}
          strokeWidth={1.75}
        />
        <span>{label}</span>
      </TooltipTrigger>
      <TooltipPopup>
        {isActive
          ? 'Rust WGC/OCR sidecar active at 0.25 Hz with dHash pre-filter'
          : 'Zero-idle-RAM guarantee: sidecar process is not spawned until a Cluster D title runs.'}
      </TooltipPopup>
    </Tooltip>
  );
}
