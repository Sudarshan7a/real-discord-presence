import { useRef, useState } from 'react';
import { BellRing, ChevronDown, Palette, ShieldAlert, Sparkles } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuShortcut, MenuTrigger } from '@/components/ui/menu';
import { Popover, PopoverDescription, PopoverPopup, PopoverTitle, PopoverTrigger } from '@/components/ui/popover';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import { anchoredToastManager, toastManager } from '@/components/ui/toast';
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip';
import {
  type DiscordPreviewTheme,
  type ReducedMotionPreference,
  type StudioDensity,
  type StudioTheme,
  useThemeStore,
} from '@/store/useThemeStore';

interface OptionRowProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<{ id: T; label: string }>;
  onChange: (value: T) => void;
}

function SegmentedOptionRow<T extends string>({ label, value, options, onChange }: OptionRowProps<T>) {
  return (
    <SegmentedControl size="sm" aria-label={label}>
      {options.map((item) => (
        <SegmentedControlItem
          key={item.id}
          data-checked={value === item.id ? '' : undefined}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}

const THEMES: ReadonlyArray<{ id: StudioTheme; label: string }> = [
  { id: 'obsidian', label: 'Obsidian' },
  { id: 'oled', label: 'Pure OLED' },
  { id: 'discord-slate', label: 'Discord Slate' },
];
const DENSITIES: ReadonlyArray<{ id: StudioDensity; label: string }> = [
  { id: 'comfortable', label: 'Comfortable' },
  { id: 'compact', label: 'Compact' },
  { id: 'mini', label: 'Mini' },
];
const PREVIEW_THEMES: ReadonlyArray<{ id: DiscordPreviewTheme; label: string }> = [
  { id: 'ash', label: 'Ash' },
  { id: 'dark', label: 'Dark' },
  { id: 'onyx', label: 'Onyx' },
];
const MOTION_MODES: ReadonlyArray<{ id: ReducedMotionPreference; label: string }> = [
  { id: 'user', label: 'System' },
  { id: 'always', label: 'Reduced' },
  { id: 'never', label: 'Full' },
];
const PILLARS = ['Flex', 'LFG', 'Discovery', 'Drama', 'Vibe'] as const;

export function ThemeSmokeTest() {
  const theme = useThemeStore((s) => s.theme);
  const density = useThemeStore((s) => s.density);
  const previewTheme = useThemeStore((s) => s.discordPreviewTheme);
  const reducedMotion = useThemeStore((s) => s.reducedMotion);
  const setTheme = useThemeStore((s) => s.setTheme);
  const setDensity = useThemeStore((s) => s.setDensity);
  const setPreviewTheme = useThemeStore((s) => s.setDiscordPreviewTheme);
  const setReducedMotion = useThemeStore((s) => s.setReducedMotion);

  const [toastCount, setToastCount] = useState(0);
  const [switchChecked, setSwitchChecked] = useState(true);
  const [disclosureOpen, setDisclosureOpen] = useState(false);
  const anchorBtnRef = useRef<HTMLButtonElement | null>(null);

  const triggerDeduplicatedToast = () => {
    const next = toastCount + 1;
    setToastCount(next);
    toastManager.add({
      id: 'presence-detected-offer',
      type: 'info',
      title: `Detected: Genshin Impact (${next})`,
      description: 'Manual Lock active — click Apply to switch presence.',
      actionProps: {
        children: 'Apply',
        onClick: () => {
          toastManager.add({
            id: 'discord-ipc-status',
            type: 'success',
            title: 'Presence Applied',
            description: 'Published activity to discord-ipc-0.',
          });
        },
      },
    });
  };

  const triggerAnchoredToast = () => {
    if (!anchorBtnRef.current) return;
    anchoredToastManager.add({
      id: 'anchored-confirm',
      title: 'Copied Debug Bundle',
      data: { tooltipStyle: true },
      positionerProps: { anchor: anchorBtnRef.current, sideOffset: 6 },
    });
  };

  return (
    <Card className="gap-4 p-4">
      <CardHeader className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <Palette className="size-4 text-primary" strokeWidth={1.75} />
              Phase UI-02 Design System &amp; Motion Verification
            </CardTitle>
            <CardDescription className="text-xs">
              3-Theme OKLCH studio, density compression, animated primitives, and deduplicated toasts.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success">Cluster A</Badge>
            <Badge variant="info">Cluster D</Badge>
            <Badge variant="warning">Yield</Badge>
            <Badge variant="error">Solo Lock</Badge>
            <Kbd>Ctrl+K</Kbd>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4 p-0">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedOptionRow label="Studio theme" value={theme} options={THEMES} onChange={setTheme} />
          <SegmentedOptionRow label="Studio density" value={density} options={DENSITIES} onChange={setDensity} />
          <SegmentedOptionRow label="Reduced motion mode" value={reducedMotion} options={MOTION_MODES} onChange={setReducedMotion} />
        </div>

        <Tabs defaultValue="primitives">
          <TabsList variant="underline" size="sm">
            <TabsTab value="primitives">Animated Primitives</TabsTab>
            <TabsTab value="preview">Discord Preview Scope</TabsTab>
            <TabsTab value="mini-check">Mini-Mode Compression</TabsTab>
          </TabsList>

          <TabsPanel value="primitives" className="pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <Dialog>
                <DialogTrigger render={<Button size="sm">Open coss Dialog</Button>} />
                <DialogPopup>
                  <DialogHeader>
                    <DialogTitle>Animated coss Dialog</DialogTitle>
                    <DialogDescription>
                      Uses @animate-ui/react Motion with OLED 1px luminous rim support.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogPanel className="font-mono text-xs tabular-nums">
                    Theme: {theme} · Density: {density} · Motion: {reducedMotion}
                  </DialogPanel>
                  <DialogFooter>
                    <DialogClose render={<Button variant="outline" size="sm">Close</Button>} />
                  </DialogFooter>
                </DialogPopup>
              </Dialog>

              <AlertDialog>
                <AlertDialogTrigger render={<Button variant="destructive-outline" size="sm">Solo-Lock Alert</Button>} />
                <AlertDialogPopup>
                  <AlertDialogHeader>
                    <AlertDialogTitle className="flex items-center gap-2">
                      <ShieldAlert className="size-4 text-destructive" />
                      Solo-Lock Guard Active
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      Stygian Onslaught (Dire) requires party size locked to 1.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogClose render={<Button size="sm">Acknowledge</Button>} />
                  </AlertDialogFooter>
                </AlertDialogPopup>
              </AlertDialog>

              <Popover>
                <PopoverTrigger render={<Button variant="outline" size="sm">Popover</Button>} />
                <PopoverPopup>
                  <PopoverTitle>Slot Options</PopoverTitle>
                  <PopoverDescription className="mt-1 font-mono text-xs tabular-nums">
                    Active theme token scope: {theme}
                  </PopoverDescription>
                </PopoverPopup>
              </Popover>

              <Menu>
                <MenuTrigger render={<Button variant="outline" size="sm">Menu</Button>} />
                <MenuPopup>
                  <MenuItem onClick={triggerDeduplicatedToast}>
                    Detect Suggestion <MenuShortcut>⌘D</MenuShortcut>
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem variant="destructive">Clear Presence</MenuItem>
                </MenuPopup>
              </Menu>

              <Tooltip>
                <TooltipTrigger render={<Button variant="secondary" size="sm">Tooltip</Button>} />
                <TooltipPopup>Roving studio tooltip via Animate UI</TooltipPopup>
              </Tooltip>

              <Button variant="secondary" size="sm" onClick={triggerDeduplicatedToast}>
                <BellRing className="size-3.5" />
                Upsert Toast ({toastCount})
              </Button>

              <Button ref={anchorBtnRef} variant="outline" size="sm" onClick={triggerAnchoredToast}>
                <Sparkles className="size-3.5" />
                Anchored Toast
              </Button>

              <label className="ml-2 inline-flex items-center gap-2 text-xs text-muted-foreground">
                <Switch checked={switchChecked} onCheckedChange={setSwitchChecked} />
                <span className="font-mono tabular-nums">{switchChecked ? 'Auto ON' : 'Auto OFF'}</span>
              </label>
            </div>

            <Collapsible open={disclosureOpen} onOpenChange={setDisclosureOpen} className="mt-3">
              <CollapsibleTrigger
                render={
                  <Button variant="ghost" size="xs" className="gap-1.5 text-muted-foreground">
                    <ChevronDown className="size-3.5" />
                    {disclosureOpen ? 'Hide Pillar Tokens' : 'Inspect Pillar & Cluster Tokens'}
                  </Button>
                }
              />
              <CollapsiblePanel>
                <div className="mt-2 flex flex-wrap gap-2 rounded-lg border border-border bg-background/60 p-2.5 text-xs">
                  {PILLARS.map((pillar) => (
                    <span
                      key={pillar}
                      className="rounded border border-border bg-secondary px-2 py-0.5 text-secondary-foreground"
                    >
                      {pillar}
                    </span>
                  ))}
                </div>
              </CollapsiblePanel>
            </Collapsible>
          </TabsPanel>

          <TabsPanel value="preview" className="pt-3">
            <div className="flex flex-col gap-3">
              <SegmentedOptionRow label="Discord preview theme" value={previewTheme} options={PREVIEW_THEMES} onChange={setPreviewTheme} />
              <div
                data-discord-theme={previewTheme}
                className="max-w-sm rounded-xl border border-discord-border bg-discord-surface p-3.5 text-discord-foreground"
              >
                <div className="text-[11px] font-semibold uppercase tracking-wide text-discord-muted">
                  Playing a game · {previewTheme}
                </div>
                <div className="mt-1 text-sm font-semibold">Genshin Impact</div>
                <div className="text-xs text-discord-muted">Stygian Onslaught — Fearless</div>
                <div className="mt-1 font-mono text-xs text-discord-online tabular-nums">04:18 elapsed</div>
              </div>
            </div>
          </TabsPanel>

          <TabsPanel value="mini-check" className="pt-3">
            <div className="flex max-w-[344px] items-center gap-2 rounded-lg border border-border bg-background/70 p-2">
              <Input size="sm" defaultValue="Explore Nod-Krai" aria-label="Mini input check" />
              <Button size="sm">Apply</Button>
            </div>
          </TabsPanel>
        </Tabs>
      </CardContent>
    </Card>
  );
}
