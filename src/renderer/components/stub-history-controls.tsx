import { useEffect, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, Clock, Copy, Link2, ShieldAlert, Trash2 } from 'lucide-react';
import type { BridgeStatusSummary } from '@shared/ipc-contract';
import type { StubRuntimeState } from '@shared/stub-schema';
import { formatEligibilityReadout, getCompatibilityPillLabel } from '../../core/stub-ui-formatters';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { toastManager } from '@/components/ui/toast';

interface StubHistoryControlsProps {
  appId: string;
}

export function StubHistoryControls({ appId }: StubHistoryControlsProps) {
  const [state, setState] = useState<StubRuntimeState | null>(null);
  const [bridge, setBridge] = useState<BridgeStatusSummary | null>(null);
  const [copiedBridge, setCopiedBridge] = useState(false);
  const [variantsOpen, setVariantsOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const api = window.presenceApi;
    if (!api) return;
    void api.getStubState(appId).then(setState);
    void api.getBridgeStatus().then(setBridge);
    const unsubStub = api.onStubStateChanged(setState);
    const unsubBridge = api.onBridgeStateChanged(setBridge);
    return () => {
      unsubStub();
      unsubBridge();
    };
  }, [appId]);

  useEffect(() => {
    if (!state?.active || !state.startedAtMs) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [state?.active, state?.startedAtMs]);

  const handleCopyBridgeSnippet = async () => {
    const res = await window.presenceApi?.copyBridgeSnippet();
    if (!res?.copied) return;
    setCopiedBridge(true);
    window.setTimeout(() => setCopiedBridge(false), 1500);
    toastManager.add({
      type: 'info',
      title: 'Console Bridge Snippet Copied',
      description: `Paste into Discord Desktop DevTools Console (Ctrl+Shift+I) to link on 127.0.0.1:${res.port ?? 23210}.`,
    });
  };

  const handleToggle = async (checked: boolean) => {
    const next = await window.presenceApi?.setStubEnabled(checked);
    if (next) setState(next);
  };

  const handleOverrideChange = async (exe: string) => {
    const next = await window.presenceApi?.setStubExecutableOverride(appId, exe || null);
    if (next) setState(next);
  };

  const handleClearCache = async () => {
    const res = await window.presenceApi?.clearStubCache();
    toastManager.add({
      type: 'info',
      title: 'Stub Cache Cleared',
      description: `Removed ${res?.clearedFiles ?? 0} cached stub folder(s).`,
    });
  };

  return (
    <div
      data-tour="stub-bridge"
      className="flex flex-col gap-2.5 rounded-xl border border-border bg-card/40 p-3.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2.5">
        <div className="flex items-center gap-2">
          <Link2 className="size-3.5 text-muted-foreground" strokeWidth={1.75} />
          <Badge variant={bridge?.connected ? 'success' : 'outline'} size="sm" className="text-[10px]">
            {bridge?.connected
              ? `Console Bridge: Connected (${bridge.port ?? 23210})`
              : `Console Bridge: Waiting (${bridge?.port ?? 23210})`}
          </Badge>
        </div>
        <Button size="xs" variant="secondary" onClick={() => void handleCopyBridgeSnippet()}>
          {copiedBridge ? <Check className="size-3.5" strokeWidth={1.75} /> : <Copy className="size-3.5" strokeWidth={1.75} />}
          <span>{copiedBridge ? 'Copied Snippet' : 'Copy Console Bridge Snippet'}</span>
        </Button>
      </div>

      {state ? (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-foreground">
                  Sync &quot;Last Played&quot; History (Local Process Stub)
                </span>
                <Badge
                  variant={state.blockReason ? 'warning' : state.tier === 'tier4_ipc_only' ? 'outline' : 'secondary'}
                  size="sm"
                  className="text-[10px]"
                >
                  {getCompatibilityPillLabel(state)}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Stages a zero-CPU local stub matching Discord&apos;s Win32 registry so manual sessions update Activity History. Does not target Discord Quests.
              </p>
            </div>

            <Switch
              checked={state.enabled}
              onCheckedChange={(val) => void handleToggle(Boolean(val))}
              aria-label="Sync Last Played History"
            />
          </div>

          {state.multiDiscordClientWarning ? (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-300">
              <AlertTriangle className="size-3.5 shrink-0" strokeWidth={1.75} />
              <span>
                Multiple Discord Desktop clients detected — Windows process detection applies to all running Discord accounts.
              </span>
            </div>
          ) : null}

          {state.enabled && state.active ? (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-background/60 px-2.5 py-1.5 text-[11px]">
              <Clock className="size-3.5 shrink-0 text-sky-400" strokeWidth={1.75} />
              <span className="font-mono tabular-nums">
                {formatEligibilityReadout(state.startedAtMs, nowMs)}
              </span>
            </div>
          ) : null}

          {state.blockReason === 'ANTICHEAT_ACTIVE' ? (
            <div className="flex items-center gap-2 text-[11px] text-amber-300">
              <ShieldAlert className="size-3.5 shrink-0" strokeWidth={1.75} />
              <span>Anti-cheat runtime detected; stub spawning blocked safely (IPC-only active).</span>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            {state.availableExecutables.length > 1 ? (
              <Button size="xs" variant="ghost" onClick={() => setVariantsOpen((v) => !v)}>
                <ChevronDown className="size-3.5" strokeWidth={1.75} />
                <span>Executable Variant ({state.selectedExecutable ?? 'Auto'})</span>
              </Button>
            ) : (
              <span />
            )}

            <Button size="xs" variant="outline" onClick={() => void handleClearCache()}>
              <Trash2 className="size-3.5" strokeWidth={1.75} />
              <span>Clear Stub Cache</span>
            </Button>
          </div>

          {variantsOpen && state.availableExecutables.length > 1 ? (
            <select
              value={state.selectedExecutable ?? ''}
              onChange={(e) => void handleOverrideChange(e.target.value)}
              aria-label="Executable Variant Override"
              className="h-7 rounded-md border border-input bg-background px-2 text-xs"
            >
              {state.availableExecutables.map((exe) => (
                <option key={exe} value={exe}>
                  {exe}
                </option>
              ))}
            </select>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
