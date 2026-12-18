import { ChevronRight } from 'lucide-react';
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip';

interface FlowConnectorProps {
  baseMinutes: number;
  jitterEnabled: boolean;
}

export function FlowConnector({ baseMinutes, jitterEnabled }: FlowConnectorProps) {
  const minM = Math.max(1, Math.round(baseMinutes * 0.8));
  const maxM = Math.max(1, Math.round(baseMinutes * 1.2));
  const label = jitterEnabled ? `${minM}–${maxM}m` : `${baseMinutes}m`;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <div className="flex shrink-0 flex-col items-center justify-center gap-0.5 px-1 text-muted-foreground select-none" />
        }
      >
        <ChevronRight className="size-4" strokeWidth={1.75} />
        <span className="font-mono text-[9px] tabular-nums">{label}</span>
      </TooltipTrigger>
      <TooltipPopup>
        {jitterEnabled
          ? `Human Jitter (±20%): transitions randomly between ${minM}m and ${maxM}m`
          : `Fixed duration: transitions after ${baseMinutes}m`}
      </TooltipPopup>
    </Tooltip>
  );
}
