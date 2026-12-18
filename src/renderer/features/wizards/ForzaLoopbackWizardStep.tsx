import { useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const LOOPBACK_CMD =
  'CheckNetIsolation LoopbackExempt -a -n="Microsoft.SunriseBaseGame_8wekyb3d8bbwe"';

export function ForzaLoopbackWizardStep() {
  const [copied, setCopied] = useState(false);
  const [diag, setDiag] = useState<{ exempt?: boolean; port?: number; note?: string } | null>(null);
  const [checking, setChecking] = useState(false);

  const handleCheck = async () => {
    setChecking(true);
    try {
      const res = await window.presenceApi?.checkForzaLoopback();
      if (res && typeof res === 'object') {
        const obj = res as Record<string, unknown>;
        setDiag({
          exempt: Boolean(obj.exempt ?? obj.ok),
          port: typeof obj.port === 'number' ? obj.port : 31339,
          note: typeof obj.note === 'string' ? obj.note : undefined,
        });
      }
    } finally {
      setChecking(false);
    }
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(LOOPBACK_CMD);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className="text-xs font-semibold text-foreground">
          Forza Horizon 6 UWP Loopback Exemption
        </h3>
        <p className="text-[11px] text-muted-foreground">
          Windows Store / UWP apps block 127.0.0.1 UDP telemetry by default until a local
          AppContainer loopback exemption is granted.
        </p>
      </div>

      <div className="rounded-lg border border-border bg-background p-3 text-xs">
        <div className="font-medium text-foreground">In-Game Data Out Settings</div>
        <div className="mt-1 flex gap-4 font-mono text-[11px] text-muted-foreground tabular-nums">
          <span>Data Out: ON</span>
          <span>IP: 127.0.0.1</span>
          <span>Port: {diag?.port ?? 31339}</span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card/50 p-2.5">
        <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-foreground">
          {LOOPBACK_CMD}
        </code>
        <Button size="xs" variant="outline" onClick={() => void handleCopy()}>
          {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </Button>
      </div>

      <div className="flex items-center justify-between">
        {diag ? (
          <Badge variant={diag.exempt ? 'success' : 'warning'} size="sm">
            {diag.exempt ? 'Loopback Exempt Active' : diag.note ?? 'Waiting for exemption / UDP packets'}
          </Badge>
        ) : (
          <span className="text-[11px] text-muted-foreground">
            Run CheckNetIsolation in an elevated PowerShell if UDP packets do not arrive.
          </span>
        )}
        <Button size="sm" variant="secondary" disabled={checking} onClick={() => void handleCheck()}>
          <RefreshCw className="size-3.5" strokeWidth={1.75} />
          <span>{checking ? 'Checking...' : 'Check Loopback'}</span>
        </Button>
      </div>
    </div>
  );
}
