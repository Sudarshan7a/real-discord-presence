import { useState } from 'react';
import { ChevronDown, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { isStrictHttpsUrl, type StatusDisplayType } from '@shared/pack-schema';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import { HttpsUrlField, validateOptionalHttpsUrl } from '@/features/composer/HttpsUrlField';
import {
  type DraftTimerMode,
  useComposerDraftStore,
} from '@/features/composer/useComposerDraftStore';
import { cn } from '@/lib/utils';

const STATUS_LABELS: Record<StatusDisplayType, string> = {
  0: 'Game Name',
  1: 'State',
  2: 'Details',
};

export function AdvancedPresenceDrawer() {
  const [open, setOpen] = useState(false);

  const statusDisplayType = useComposerDraftStore((s) => s.statusDisplayType);
  const detailsUrl = useComposerDraftStore((s) => s.detailsUrl);
  const stateUrl = useComposerDraftStore((s) => s.stateUrl);
  const largeImageOverride = useComposerDraftStore((s) => s.largeImageOverride);
  const largeUrl = useComposerDraftStore((s) => s.largeUrl);
  const smallUrl = useComposerDraftStore((s) => s.smallUrl);
  const buttons = useComposerDraftStore((s) => s.buttons);
  const timerMode = useComposerDraftStore((s) => s.timerMode);
  const countdownMinutes = useComposerDraftStore((s) => s.countdownMinutes);
  const resetActivityTimerOnApply = useComposerDraftStore((s) => s.resetActivityTimerOnApply);

  const setStatusDisplayType = useComposerDraftStore((s) => s.setStatusDisplayType);
  const setDetailsUrl = useComposerDraftStore((s) => s.setDetailsUrl);
  const setStateUrl = useComposerDraftStore((s) => s.setStateUrl);
  const setLargeImageOverride = useComposerDraftStore((s) => s.setLargeImageOverride);
  const setLargeUrl = useComposerDraftStore((s) => s.setLargeUrl);
  const setSmallUrl = useComposerDraftStore((s) => s.setSmallUrl);
  const setButtons = useComposerDraftStore((s) => s.setButtons);
  const setTimerMode = useComposerDraftStore((s) => s.setTimerMode);
  const setCountdownMinutes = useComposerDraftStore((s) => s.setCountdownMinutes);
  const setResetActivityTimerOnApply = useComposerDraftStore((s) => s.setResetActivityTimerOnApply);

  const urlCount = [detailsUrl, stateUrl, largeUrl, smallUrl].filter((u) => u.trim().length > 0).length;
  const summaryParts: string[] = [`Status: ${STATUS_LABELS[statusDisplayType]}`];
  if (urlCount > 0) summaryParts.push(`${urlCount} URL${urlCount > 1 ? 's' : ''}`);
  if (buttons.length > 0) summaryParts.push(`${buttons.length} Btn`);

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      data-tour="advanced-rpc"
      className="rounded-lg border border-border bg-card/40"
    >
      <CollapsibleTrigger
        className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-foreground hover:bg-accent/40"
      >
        <div className="flex items-center gap-2">
          <ExternalLink className="size-3.5 text-muted-foreground" strokeWidth={1.75} />
          <span>Advanced RPC, Links &amp; Timers</span>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" size="sm" className="font-mono text-[10px]">
            {summaryParts.join(' · ')}
          </Badge>
          <ChevronDown
            className={cn('size-3.5 text-muted-foreground transition-transform', open && 'rotate-180')}
            strokeWidth={1.75}
          />
        </div>
      </CollapsibleTrigger>

      <CollapsiblePanel className="border-t border-border/60 p-3">
        <div className="flex flex-col gap-4">
          {/* status_display_type */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-foreground">Member-List Display (status_display_type)</div>
              <div className="text-[11px] text-muted-foreground">Controls what friends see next to "Playing"</div>
            </div>
            <SegmentedControl size="sm">
              {([0, 1, 2] as StatusDisplayType[]).map((val) => (
                <SegmentedControlItem
                  key={val}
                  aria-pressed={statusDisplayType === val}
                  data-selected={statusDisplayType === val ? '' : undefined}
                  onClick={() => setStatusDisplayType(val)}
                >
                  {val}: {STATUS_LABELS[val]}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
          </div>

          {/* Clickable URLs & Animated Artwork URL */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <HttpsUrlField
              id="rpc-details-url"
              label="Details URL"
              value={detailsUrl}
              placeholder="https://genshin.hoyoverse.com"
              onChange={setDetailsUrl}
            />
            <HttpsUrlField
              id="rpc-state-url"
              label="State URL"
              value={stateUrl}
              placeholder="https://discord.gg/..."
              onChange={setStateUrl}
            />
            <HttpsUrlField
              id="rpc-large-url"
              label="Large Artwork URL"
              value={largeUrl}
              placeholder="https://..."
              onChange={setLargeUrl}
            />
            <HttpsUrlField
              id="rpc-small-url"
              label="Small Badge URL"
              value={smallUrl}
              placeholder="https://..."
              onChange={setSmallUrl}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="rpc-large-image-override" className="text-[11px] font-medium text-muted-foreground">
              External Animated Artwork (WebP / AVIF / GIF https:// URL or portal key)
            </label>
            <Input
              id="rpc-large-image-override"
              size="sm"
              value={largeImageOverride}
              onChange={(e) => setLargeImageOverride(e.target.value)}
              placeholder="https://cdn.example.com/cover.webp"
              aria-invalid={
                largeImageOverride.trim().includes(':') && !isStrictHttpsUrl(largeImageOverride.trim())
                  ? true
                  : undefined
              }
            />
          </div>

          {/* Custom Buttons (max 2) */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-foreground">Custom Buttons (Max 2)</div>
                <div className="text-[11px] text-muted-foreground">
                  Visible to other Discord users on your profile.
                </div>
              </div>
              {buttons.length < 2 ? (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => setButtons([...buttons, { label: '', url: '' }])}
                >
                  <Plus className="size-3" strokeWidth={1.75} />
                  <span>Add Button</span>
                </Button>
              ) : null}
            </div>

            {buttons.map((btn, idx) => {
              const btnUrlErr = validateOptionalHttpsUrl(btn.url);
              return (
                <div key={idx} className="flex flex-col gap-1 rounded-md border border-border/70 p-2">
                  <div className="flex items-center gap-2">
                    <Input
                      size="sm"
                      maxLength={32}
                      value={btn.label}
                      onChange={(e) => {
                        const next = buttons.map((b, i) => (i === idx ? { ...b, label: e.target.value } : b));
                        setButtons(next);
                      }}
                      placeholder={`Button ${idx + 1} label (1–32 chars)`}
                      className="w-44"
                    />
                    <Input
                      size="sm"
                      maxLength={256}
                      value={btn.url}
                      onChange={(e) => {
                        const next = buttons.map((b, i) => (i === idx ? { ...b, url: e.target.value } : b));
                        setButtons(next);
                      }}
                      placeholder="https://..."
                      aria-invalid={Boolean(btnUrlErr) || undefined}
                      className="flex-1"
                    />
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`Remove button ${idx + 1}`}
                      onClick={() => setButtons(buttons.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="size-3.5 text-muted-foreground" strokeWidth={1.75} />
                    </Button>
                  </div>
                  {btnUrlErr ? <p className="text-[11px] text-destructive">{btnUrlErr}</p> : null}
                </div>
              );
            })}
          </div>

          {/* Timer Mode */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-foreground">Timer Mode</span>
              <SegmentedControl size="sm">
                {(['session', 'activity', 'countdown'] as DraftTimerMode[]).map((mode) => (
                  <SegmentedControlItem
                    key={mode}
                    aria-pressed={timerMode === mode}
                    data-selected={timerMode === mode ? '' : undefined}
                    onClick={() => setTimerMode(mode)}
                  >
                    {mode === 'session' ? 'Session' : mode === 'activity' ? 'Activity' : 'Countdown'}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
            </div>

            {timerMode === 'countdown' ? (
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-muted-foreground">Minutes</span>
                <Input
                  size="sm"
                  type="number"
                  min={1}
                  max={720}
                  value={String(countdownMinutes)}
                  onChange={(e) => {
                    const n = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(n)) setCountdownMinutes(n);
                  }}
                  className="w-16 font-mono tabular-nums"
                />
              </div>
            ) : (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>Reset activity timer on apply</span>
                <Switch
                  checked={resetActivityTimerOnApply}
                  onCheckedChange={setResetActivityTimerOnApply}
                />
              </label>
            )}
          </div>
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
