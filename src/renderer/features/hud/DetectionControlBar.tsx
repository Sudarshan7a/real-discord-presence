import { Activity, AlertTriangle, Lock, PictureInPicture2, Radio, Settings, Square, Unlock } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { executeAction } from '@/actions/actionRegistry';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Group, GroupSeparator } from '@/components/ui/group';
import { Toolbar } from '@/components/ui/toolbar';
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip';
import { ArbitratorStatusPill } from '@/features/hud/ArbitratorStatusPill';
import { VisionSidecarPill } from '@/features/hud/VisionSidecarPill';
import { usePresenceStore } from '@/store/usePresenceStore';
import { useShellStore } from '@/store/useShellStore';
import { cn } from '@/lib/utils';

interface DetectionControlBarProps {
  onOpenSettings: () => void;
}

export function DetectionControlBar({ onOpenSettings }: DetectionControlBarProps) {
  const { manualLock, yieldToNative, adminElevationMismatch, isPresenceRunning } = usePresenceStore(
    useShallow((s) => ({
      manualLock: s.arbitrator.manualLock,
      yieldToNative: s.arbitrator.yieldToNative,
      adminElevationMismatch: s.arbitrator.adminElevationMismatch,
      isPresenceRunning: Boolean(s.activePresence.gameId),
    }))
  );
  const setActiveWizard = useShellStore((s) => s.setActiveWizard);
  const isSignalInspectorOpen = useShellStore((s) => s.isSignalInspectorOpen);
  const toggleSignalInspector = useShellStore((s) => s.toggleSignalInspector);

  return (
    <Toolbar
      data-slot="detection-control-bar"
      data-tour="detection-bar"
      className="flex h-[42px] w-full shrink-0 items-center justify-between border-t border-border bg-sidebar px-3 text-xs"
    >
      <ArbitratorStatusPill />

      <div className="flex items-center gap-2">
        {adminElevationMismatch ? (
          <Button
            size="xs"
            variant="outline"
            onClick={() => setActiveWizard('elevation-parity')}
            className="gap-1 border-warning/50 bg-warning/15 text-warning hover:bg-warning/25"
          >
            <AlertTriangle className="size-3" strokeWidth={1.75} />
            <span>Elevation Mismatch</span>
          </Button>
        ) : null}

        <VisionSidecarPill />

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="xs"
                variant={isSignalInspectorOpen ? 'secondary' : 'outline'}
                onClick={toggleSignalInspector}
                aria-label="Toggle Live Signal Inspector"
              />
            }
          >
            <Activity className="size-3" strokeWidth={1.75} />
            <span>Inspector</span>
          </TooltipTrigger>
          <TooltipPopup>Live Signal Inspector (Ctrl+Shift+I)</TooltipPopup>
        </Tooltip>

        {isPresenceRunning ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="xs"
                  variant="destructive"
                  onClick={() => void executeAction('presence.clearActive')}
                  aria-label="Stop Presence"
                />
              }
            >
              <Square className="size-3 fill-current" strokeWidth={1.75} />
              <span>Stop</span>
            </TooltipTrigger>
            <TooltipPopup>Stop Active Presence &amp; Clear Discord Status</TooltipPopup>
          </Tooltip>
        ) : null}

        <Group>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="xs"
                  variant={manualLock ? 'default' : 'outline'}
                  onClick={() => void executeAction('presence.toggleManualLock')}
                  className={cn(manualLock && 'border-warning/60')}
                />
              }
            >
              {manualLock ? (
                <Lock className="size-3" strokeWidth={1.75} />
              ) : (
                <Unlock className="size-3" strokeWidth={1.75} />
              )}
              <span>{manualLock ? 'Locked' : 'Manual Lock'}</span>
            </TooltipTrigger>
            <TooltipPopup>Toggle Manual Lock (Ctrl+Shift+L)</TooltipPopup>
          </Tooltip>

          <GroupSeparator />

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="xs"
                  variant={yieldToNative ? 'secondary' : 'outline'}
                  onClick={() => void executeAction('presence.toggleYieldNative')}
                />
              }
            >
              <Radio className="size-3" strokeWidth={1.75} />
              <span>{yieldToNative ? 'Yielded to Native' : 'Yield Native'}</span>
              {yieldToNative ? (
                <Badge variant="warning" size="sm" className="ml-0.5 text-[9px]">
                  ON
                </Badge>
              ) : null}
            </TooltipTrigger>
            <TooltipPopup>Yield to Discord Native Social SDK / Quests (Ctrl+Shift+Y)</TooltipPopup>
          </Tooltip>
        </Group>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="Open Companion Mini-Mode"
                onClick={() => void executeAction('ui.openMiniMode')}
              />
            }
          >
            <PictureInPicture2 className="size-3.5 text-muted-foreground" strokeWidth={1.75} />
          </TooltipTrigger>
          <TooltipPopup>Companion Mini-Mode (Ctrl+Shift+M)</TooltipPopup>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="Open Studio Settings"
                onClick={onOpenSettings}
              />
            }
          >
            <Settings className="size-3.5 text-muted-foreground" strokeWidth={1.75} />
          </TooltipTrigger>
          <TooltipPopup>Studio Settings &amp; Wizards</TooltipPopup>
        </Tooltip>
      </div>
    </Toolbar>
  );
}
