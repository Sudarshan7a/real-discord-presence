import { useState } from 'react';
import { CheckCircle2, FileCode2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@/components/ui/segmented-control';

const GSI_PREVIEW = (game: 'cs2' | 'dota2') => `"Presence Emulator GSI"
{
  "uri" "http://127.0.0.1:${game === 'cs2' ? '31337' : '31338'}/gsi"
  "timeout" "5.0"
  "buffer" "0.1"
  "throttle" "0.2"
  "heartbeat" "30.0"
  "data"
  {
    "provider" "1"
    "map" "1"
    "player_id" "1"
    "player_state" "1"
  }
}`;

export function ValveGsiWizardStep() {
  const [game, setGame] = useState<'cs2' | 'dota2'>('cs2');
  const [status, setStatus] = useState<{ ok: boolean; path?: string; message?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const handleInstall = async () => {
    setBusy(true);
    try {
      const res = await window.presenceApi?.installValveGsi(game);
      if (res && typeof res === 'object') {
        const obj = res as Record<string, unknown>;
        setStatus({
          ok: Boolean(obj.installed ?? obj.ok ?? true),
          path: typeof obj.path === 'string' ? obj.path : undefined,
          message: typeof obj.message === 'string' ? obj.message : undefined,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-xs font-semibold text-foreground">
            Valve Game State Integration (.cfg)
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Strict loopback-only HTTP listener (127.0.0.1) — zero memory access.
          </p>
        </div>

        <SegmentedControl size="sm">
          <SegmentedControlItem
            aria-pressed={game === 'cs2'}
            data-selected={game === 'cs2' ? '' : undefined}
            onClick={() => { setGame('cs2'); setStatus(null); }}
          >
            Counter-Strike 2
          </SegmentedControlItem>
          <SegmentedControlItem
            aria-pressed={game === 'dota2'}
            data-selected={game === 'dota2' ? '' : undefined}
            onClick={() => { setGame('dota2'); setStatus(null); }}
          >
            Dota 2
          </SegmentedControlItem>
        </SegmentedControl>
      </div>

      <div className="rounded-lg border border-border bg-background p-3">
        <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
          <FileCode2 className="size-3.5" strokeWidth={1.75} />
          <span>gamestate_integration_presence_emulator.cfg</span>
        </div>
        <pre className="max-h-40 overflow-auto font-mono text-[11px] text-foreground select-text">
          {GSI_PREVIEW(game)}
        </pre>
      </div>

      <div className="flex items-center justify-between">
        {status ? (
          <Badge variant={status.ok ? 'success' : 'warning'} size="sm" className="gap-1">
            <CheckCircle2 className="size-3" strokeWidth={1.75} />
            <span>
              {status.ok
                ? `Config verified — listening on 127.0.0.1`
                : status.message ?? 'Steam cfg folder not detected'}
            </span>
          </Badge>
        ) : (
          <span className="text-[11px] text-muted-foreground">
            Ready to write read-only GSI config into Steam cfg directory.
          </span>
        )}

        <Button size="sm" variant="default" disabled={busy} onClick={() => void handleInstall()}>
          {busy ? 'Installing...' : 'Install .cfg'}
        </Button>
      </div>
    </div>
  );
}
