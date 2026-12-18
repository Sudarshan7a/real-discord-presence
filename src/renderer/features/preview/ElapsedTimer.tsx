import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ElapsedTimerProps {
  startMs?: number | null;
  endMs?: number | null;
  className?: string;
  compact?: boolean;
}

export function formatDurationHms(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

export function ElapsedTimer({
  startMs,
  endMs,
  className,
  compact = false,
}: ElapsedTimerProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [startMs, endMs]);

  let label = '00:00 elapsed';
  if (typeof endMs === 'number' && endMs > 0) {
    const leftSec = Math.max(0, Math.floor((endMs - nowMs) / 1000));
    label = compact ? `${formatDurationHms(leftSec)} left` : `${formatDurationHms(leftSec)} left`;
  } else if (typeof startMs === 'number' && startMs > 0) {
    const elapsedSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
    label = compact ? formatDurationHms(elapsedSec) : `${formatDurationHms(elapsedSec)} elapsed`;
  }

  return (
    <span
      data-slot="elapsed-timer"
      className={cn(
        'inline-flex items-center gap-1 font-mono text-xs tabular-nums',
        className
      )}
    >
      <Clock className="size-3 shrink-0" strokeWidth={1.75} />
      <span>{label}</span>
    </span>
  );
}
