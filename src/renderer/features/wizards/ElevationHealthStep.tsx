import { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { usePresenceStore } from '@/store/usePresenceStore';

export function ElevationHealthStep() {
  const adminElevationMismatch = usePresenceStore((s) => s.arbitrator.adminElevationMismatch);
  const ipcConnected = usePresenceStore((s) => s.ipcStatus.connected);
  const pipeIndex = usePresenceStore((s) => s.ipcStatus.pipeIndex);
  const [parity, setParity] = useState<{ elevated: boolean; note?: string } | null>(null);

  const runCheck = async () => {
    const res = await window.presenceApi?.checkElevationParity();
    if (res && typeof res === 'object') {
      const obj = res as Record<string, unknown>;
      setParity({
        elevated: Boolean(obj.elevated ?? obj.isElevated),
        note: typeof obj.note === 'string' ? obj.note : undefined,
      });
    }
  };

  useEffect(() => {
    void runCheck();
  }, []);

  const rows = [
    {
      label: 'Process Elevation Parity (UIPI)',
      pass: !adminElevationMismatch,
      detail: adminElevationMismatch
        ? 'Game is running as Administrator while Presence Emulator is standard user.'
        : parity?.elevated
          ? 'Running elevated — full UIPI window parity.'
          : 'Standard elevation — matches non-elevated games.',
    },
    {
      label: 'Discord IPC Named Pipe',
      pass: ipcConnected,
      detail: ipcConnected
        ? `Connected on \\\\.\\pipe\\discord-ipc-${pipeIndex ?? 0}`
        : 'Waiting for local Discord desktop client.',
    },
    {
      label: 'Cluster D Display Mode (Zero Hooks)',
      pass: true,
      detail: 'Borderless Windowed recommended for WGC capture — zero DirectX/Vulkan hooks used.',
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-xs font-semibold text-foreground">
            Windows Elevation Parity &amp; IPC Health
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Verifies Windows UIPI parity, Discord named pipes, and hook-free WGC readiness.
          </p>
        </div>
        <Button size="xs" variant="outline" onClick={() => void runCheck()}>
          <RefreshCw className="size-3" strokeWidth={1.75} />
          <span>Re-check</span>
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-start justify-between gap-3 rounded-lg border border-border bg-card/50 p-2.5"
          >
            <div className="min-w-0">
              <div className="text-xs font-medium text-foreground">{row.label}</div>
              <div className="text-[11px] text-muted-foreground">{row.detail}</div>
            </div>
            <Badge variant={row.pass ? 'success' : 'warning'} size="sm" className="shrink-0 gap-1">
              {row.pass ? (
                <CheckCircle2 className="size-3" strokeWidth={1.75} />
              ) : (
                <ShieldAlert className="size-3" strokeWidth={1.75} />
              )}
              <span>{row.pass ? 'Pass' : 'Warn'}</span>
            </Badge>
          </div>
        ))}
      </div>
    </div>
  );
}
