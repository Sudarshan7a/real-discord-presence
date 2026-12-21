import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, FolderOpen, RefreshCw, ShieldCheck, Wrench } from 'lucide-react';
import type { AppSettings } from '@shared/types';
import { PriorityRegistrySettingsCard } from '@/components/PriorityRegistrySettingsCard';
import {
  DEFAULT_PRIORITY_REGISTRY_CONFIG,
  type PriorityRegistryConfig,
} from '../../../native-engine/priority-registry-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@/components/ui/segmented-control';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import { anchoredToastManager } from '@/components/ui/toast';
import { useShellStore } from '@/store/useShellStore';
import { HelpFeedbackTab } from './HelpFeedbackTab';
import {
  type ReducedMotionPreference,
  type StudioDensity,
  type StudioTheme,
  useThemeStore,
} from '@/store/useThemeStore';

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const PRIVACY_ITEMS = [
  'Official local Discord IPC named pipes only (\\\\.\\pipe\\discord-ipc-*)',
  'Zero process memory reading, DLL injection, or DirectX/Vulkan hooks',
  'Raw IPv4 addresses and OS usernames redacted before export',
  'Zero cloud telemetry — 100% local state',
];

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  const theme = useThemeStore((s) => s.theme);
  const density = useThemeStore((s) => s.density);
  const reducedMotion = useThemeStore((s) => s.reducedMotion);
  const setTheme = useThemeStore((s) => s.setTheme);
  const setDensity = useThemeStore((s) => s.setDensity);
  const setReducedMotion = useThemeStore((s) => s.setReducedMotion);
  const setActiveWizard = useShellStore((s) => s.setActiveWizard);

  const [loaded, setLoaded] = useState<AppSettings | null>(null);
  const [afkMinutes, setAfkMinutes] = useState(10);
  const [quietEnabled, setQuietEnabled] = useState(false);
  const [quietStart, setQuietStart] = useState('23:00');
  const [quietEnd, setQuietEnd] = useState('07:00');
  const [launchToTray, setLaunchToTray] = useState(false);
  const [priorityConfig, setPriorityConfig] = useState<PriorityRegistryConfig>(() => ({
    ...DEFAULT_PRIORITY_REGISTRY_CONFIG,
    priorityMode: 'top_priority',
  }));
  const [prioritySaving, setPrioritySaving] = useState(false);
  const exportBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    void window.presenceApi?.getSettings().then((s) => {
      if (!s) return;
      setLoaded(s);
      setAfkMinutes(s.idleAfk.thresholdMinutes);
      setQuietEnabled(s.quietHours.enabled);
      setQuietStart(s.quietHours.startHHMM);
      setQuietEnd(s.quietHours.endHHMM);
      setLaunchToTray(s.minimizeToTray);
    });
    void window.presenceApi?.priorityRegistry?.getConfig().then((cfg) => {
      if (cfg) setPriorityConfig(cfg);
    });
  }, [open]);

  const savePriorityConfig = (patch: Partial<PriorityRegistryConfig>) => {
    setPriorityConfig((prev) => ({ ...prev, ...patch }));
    setPrioritySaving(true);
    void window.presenceApi?.priorityRegistry
      ?.updateConfig(patch)
      .then((next) => {
        if (next) setPriorityConfig(next);
      })
      .finally(() => setPrioritySaving(false));
  };

  const saveQuiet = (enabled: boolean, startHHMM: string, endHHMM: string) => {
    void window.presenceApi?.updateSettings({ quietHours: { enabled, startHHMM, endHHMM } });
  };

  const saveAfk = (thresholdMinutes: number) => {
    if (!loaded) return;
    void window.presenceApi?.updateSettings({
      idleAfk: { ...loaded.idleAfk, thresholdMinutes },
    });
  };

  const handleExportBundle = async () => {
    await window.presenceApi?.copyDebugBundle();
    anchoredToastManager.add({
      title: 'Bundle exported',
      description: 'Redacted diagnostic bundle copied to clipboard.',
      type: 'success',
      positionerProps: { anchor: exportBtnRef.current ?? undefined, side: 'top' },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-[680px]">
        <DialogHeader>
          <DialogTitle>Studio Settings &amp; Diagnostics</DialogTitle>
          <DialogDescription>
            Configure appearance, Quiet Hours, AFK automation, and privacy-safe diagnostics.
          </DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <Tabs defaultValue="appearance">
            <TabsList variant="underline" className="mb-4">
              <TabsTab value="appearance">Appearance</TabsTab>
              <TabsTab value="automation">Automation &amp; Quiet</TabsTab>
              <TabsTab value="priority">Activity Priority</TabsTab>
              <TabsTab value="packs">Detection &amp; Packs</TabsTab>
              <TabsTab value="privacy">Diagnostics &amp; Privacy</TabsTab>
              <TabsTab value="help">Help &amp; Feedback</TabsTab>
            </TabsList>

            <TabsPanel value="appearance" className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-medium text-foreground">Studio Theme</div>
                  <div className="text-[11px] text-muted-foreground">Matte-dark OKLCH surface system</div>
                </div>
                <SegmentedControl size="sm">
                  {([
                    ['obsidian', 'Obsidian'],
                    ['oled', 'Pure OLED'],
                    ['discord-slate', 'Discord Slate'],
                  ] as Array<[StudioTheme, string]>).map(([id, label]) => (
                    <SegmentedControlItem key={id} aria-pressed={theme === id} data-selected={theme === id ? '' : undefined} onClick={() => setTheme(id)}>
                      {label}
                    </SegmentedControlItem>
                  ))}
                </SegmentedControl>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-medium text-foreground">Density</div>
                  <div className="text-[11px] text-muted-foreground">Adjust row &amp; composer spacing</div>
                </div>
                <SegmentedControl size="sm">
                  {([
                    ['comfortable', 'Comfortable'],
                    ['compact', 'Compact'],
                  ] as Array<[StudioDensity, string]>).map(([id, label]) => (
                    <SegmentedControlItem key={id} aria-pressed={density === id} data-selected={density === id ? '' : undefined} onClick={() => setDensity(id)}>
                      {label}
                    </SegmentedControlItem>
                  ))}
                </SegmentedControl>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-medium text-foreground">Reduced Motion</div>
                  <div className="text-[11px] text-muted-foreground">Spring physics &amp; live pulse behavior</div>
                </div>
                <SegmentedControl size="sm">
                  {([
                    ['user', 'System'],
                    ['always', 'Reduced'],
                    ['never', 'Full'],
                  ] as Array<[ReducedMotionPreference, string]>).map(([id, label]) => (
                    <SegmentedControlItem key={id} aria-pressed={reducedMotion === id} data-selected={reducedMotion === id ? '' : undefined} onClick={() => setReducedMotion(id)}>
                      {label}
                    </SegmentedControlItem>
                  ))}
                </SegmentedControl>
              </div>

              <label className="flex items-center justify-between text-xs text-foreground">
                <span>Minimize to system tray on close</span>
                <Switch
                  checked={launchToTray}
                  onCheckedChange={(v) => {
                    setLaunchToTray(v);
                    void window.presenceApi?.updateSettings({ minimizeToTray: v });
                  }}
                />
              </label>
            </TabsPanel>

            <TabsPanel value="automation" className="flex flex-col gap-4">
              <div className="flex flex-col gap-2 rounded-lg border border-border bg-card/40 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-foreground">Quiet Hours</span>
                  <Switch
                    checked={quietEnabled}
                    onCheckedChange={(enabled) => {
                      setQuietEnabled(enabled);
                      saveQuiet(enabled, quietStart, quietEnd);
                    }}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    size="sm"
                    value={quietStart}
                    onChange={(e) => setQuietStart(e.target.value)}
                    onBlur={() => saveQuiet(quietEnabled, quietStart, quietEnd)}
                    className="w-24 font-mono tabular-nums"
                  />
                  <span className="text-xs text-muted-foreground">to</span>
                  <Input
                    size="sm"
                    value={quietEnd}
                    onChange={(e) => setQuietEnd(e.target.value)}
                    onBlur={() => saveQuiet(quietEnabled, quietStart, quietEnd)}
                    className="w-24 font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">AFK Auto-Switch Timeout</span>
                  <span className="font-mono tabular-nums text-muted-foreground">{afkMinutes} min</span>
                </div>
                <Slider
                  min={1}
                  max={60}
                  value={afkMinutes}
                  onValueChange={(val) => {
                    const n = Array.isArray(val) ? val[0] : val;
                    if (typeof n === 'number') {
                      setAfkMinutes(n);
                      saveAfk(n);
                    }
                  }}
                />
              </div>
            </TabsPanel>

            <TabsPanel value="priority" className="flex flex-col gap-3">
              <PriorityRegistrySettingsCard
                config={priorityConfig}
                saving={prioritySaving}
                onChange={savePriorityConfig}
              />
            </TabsPanel>

            <TabsPanel value="packs" className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => void window.presenceApi?.reloadPacks()}>
                  <RefreshCw className="size-3.5" strokeWidth={1.75} />
                  <span>Reload Packs (%APPDATA%)</span>
                </Button>
                <Button size="sm" variant="outline" onClick={() => void window.presenceApi?.openLogsFolder()}>
                  <FolderOpen className="size-3.5" strokeWidth={1.75} />
                  <span>Open Logs Folder</span>
                </Button>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                <Button size="sm" variant="secondary" onClick={() => { onOpenChange(false); setActiveWizard('valve-gsi'); }}>
                  <Wrench className="size-3.5" strokeWidth={1.75} />
                  <span>Valve GSI Wizard</span>
                </Button>
                <Button size="sm" variant="secondary" onClick={() => { onOpenChange(false); setActiveWizard('forza-loopback'); }}>
                  <span>Forza UWP Wizard</span>
                </Button>
                <Button size="sm" variant="secondary" onClick={() => { onOpenChange(false); setActiveWizard('elevation-parity'); }}>
                  <span>Elevation Health</span>
                </Button>
              </div>
            </TabsPanel>

            <TabsPanel value="privacy" className="flex flex-col gap-3">
              <div className="flex flex-col gap-2 rounded-lg border border-border bg-card/50 p-3 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <ShieldCheck className="size-4 text-success" strokeWidth={1.75} />
                  <span>Privacy &amp; Anti-Cheat Guarantees</span>
                </div>
                {PRIVACY_ITEMS.map((line) => (
                  <div key={line} className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <CheckCircle2 className="size-3 shrink-0 text-success" strokeWidth={1.75} />
                    <span>{line}</span>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between">
                <Badge variant="outline" size="sm" className="font-mono text-[10px]">
                  Redacted JSON Bundle
                </Badge>
                <Button ref={exportBtnRef} size="sm" variant="default" onClick={() => void handleExportBundle()}>
                  <Download className="size-3.5" strokeWidth={1.75} />
                  <span>Export Debug Bundle</span>
                </Button>
              </div>
            </TabsPanel>

            <TabsPanel value="help" className="flex flex-col gap-3">
              <HelpFeedbackTab />
            </TabsPanel>
          </Tabs>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
