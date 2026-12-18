import {
  BookOpen,
  Compass,
  Copy,
  Gamepad2,
  Minus,
  PanelLeft,
  PanelRight,
  PictureInPicture2,
  Search,
  Square,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { executeAction } from '@/actions/actionRegistry';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { usePresenceStore } from '@/store/usePresenceStore';
import { useShellStore } from '@/store/useShellStore';

export function Titlebar() {
  const { connected, status, pipeIndex, coalescingUntilMs } = usePresenceStore(
    useShallow((s) => ({
      connected: s.ipcStatus.connected,
      status: s.ipcStatus.status,
      pipeIndex: s.ipcStatus.pipeIndex,
      coalescingUntilMs: s.ipcStatus.coalescingUntilMs,
    }))
  );

  const { activeWorkspace, isSidebarCollapsed, isInspectorCollapsed, isMaximized } = useShellStore(
    useShallow((s) => ({
      activeWorkspace: s.activeWorkspace,
      isSidebarCollapsed: s.isSidebarCollapsed,
      isInspectorCollapsed: s.isInspectorCollapsed,
      isMaximized: s.isMaximized,
    }))
  );

  const isReconnectingOrCoalescing =
    status === 'reconnecting' ||
    status === 'connecting' ||
    Boolean(coalescingUntilMs && coalescingUntilMs > Date.now());

  const ipcLabel = connected
    ? `discord-ipc-${pipeIndex ?? 0}`
    : isReconnectingOrCoalescing
      ? 'Syncing IPC'
      : 'Disconnected';

  return (
    <header
      data-slot="studio-titlebar"
      className="flex h-[var(--titlebar-h)] shrink-0 items-center justify-between border-b border-border bg-sidebar select-none [-webkit-app-region:drag]"
    >
      {/* Left Zone */}
      <div className="flex items-center gap-1.5 pl-2.5 opacity-[var(--titlebar-opacity)] transition-opacity [-webkit-app-region:no-drag]">
        <div className="mr-1.5 flex items-center gap-2">
          <div className="flex size-5 items-center justify-center rounded border border-border bg-card">
            <Gamepad2 className="size-3.5 text-primary" strokeWidth={1.75} />
          </div>
          <span className="text-xs font-semibold tracking-tight text-foreground">
            Presence Studio
          </span>
        </div>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Toggle Library Sidebar"
                aria-pressed={!isSidebarCollapsed}
                variant="ghost"
                size="icon-sm"
                className={cn('size-7 text-muted-foreground', !isSidebarCollapsed && 'text-foreground')}
                onClick={() => void executeAction('ui.toggleSidebar')}
              >
                <PanelLeft className="size-3.5" strokeWidth={1.75} />
              </Button>
            }
          />
          <TooltipPopup>Toggle Sidebar (Ctrl+B)</TooltipPopup>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Toggle Live Preview Inspector"
                aria-pressed={!isInspectorCollapsed}
                variant="ghost"
                size="icon-sm"
                className={cn('size-7 text-muted-foreground', !isInspectorCollapsed && 'text-foreground')}
                onClick={() => void executeAction('ui.toggleInspector')}
              >
                <PanelRight className="size-3.5" strokeWidth={1.75} />
              </Button>
            }
          />
          <TooltipPopup>Toggle Live Preview (Ctrl+I)</TooltipPopup>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Open Learning Center"
                aria-pressed={activeWorkspace === 'learn'}
                variant={activeWorkspace === 'learn' ? 'secondary' : 'ghost'}
                size="xs"
                data-tour="learn-button"
                className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => void executeAction('nav.learn')}
              >
                <BookOpen className="size-3.5 text-primary" strokeWidth={1.75} />
                <span>Learn</span>
              </Button>
            }
          />
          <TooltipPopup>Learning Center &amp; Manual (Ctrl+4)</TooltipPopup>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Start Guided Onboarding Tour"
                variant="ghost"
                size="xs"
                className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => void executeAction('ui.startTour')}
              >
                <Compass className="size-3.5 text-info" strokeWidth={1.75} />
                <span>Tour</span>
              </Button>
            }
          />
          <TooltipPopup>Interactive Guided Tour (F1)</TooltipPopup>
        </Tooltip>
      </div>

      {/* Center Zone: Command Palette Trigger */}
      <div className="flex flex-1 justify-center px-3 opacity-[var(--titlebar-opacity)] transition-opacity">
        <button
          type="button"
          data-tour="command-palette"
          onClick={() => void executeAction('ui.openCommandPalette')}
          className="flex h-7 w-full max-w-[340px] items-center justify-between gap-2 rounded-md border border-border bg-background/60 px-2.5 text-xs text-muted-foreground transition-colors hover:border-border-specular hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring [-webkit-app-region:no-drag]"
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <Search className="size-3.5 shrink-0 opacity-75" strokeWidth={1.75} />
            <span className="truncate">Search 19,000+ games, activities, or actions...</span>
          </span>
          <Kbd className="shrink-0 text-[10px]">Ctrl K</Kbd>
        </button>
      </div>

      {/* Right Zone: IPC Pill + Mini-Mode + Windows Caption Controls */}
      <div className="flex h-full items-center [-webkit-app-region:no-drag]">
        <div className="mr-1.5 flex items-center gap-1.5 opacity-[var(--titlebar-opacity)] transition-opacity">
          <button
            type="button"
            onClick={() => useShellStore.getState().setSettingsOpen(true)}
            className="inline-flex h-6 items-center gap-1.5 rounded-full border border-border bg-background/50 px-2.5 font-mono text-[11px] text-muted-foreground tabular-nums transition-colors hover:border-border-specular hover:text-foreground"
          >
            <span
              className={cn(
                'size-2 rounded-full',
                connected
                  ? 'bg-success animate-pulse motion-reduce:animate-none'
                  : isReconnectingOrCoalescing
                    ? 'bg-warning'
                    : 'bg-muted-foreground/50'
              )}
            />
            <span>{ipcLabel}</span>
          </button>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="Pop Out Companion Mini-Mode"
                  variant="ghost"
                  size="icon-sm"
                  className="size-7 text-muted-foreground hover:text-foreground"
                  onClick={() => void executeAction('ui.openMiniMode')}
                >
                  <PictureInPicture2 className="size-3.5" strokeWidth={1.75} />
                </Button>
              }
            />
            <TooltipPopup>Companion Mini-Mode (Ctrl+Shift+M)</TooltipPopup>
          </Tooltip>
        </div>

        <div className="flex h-full items-stretch border-l border-border">
          <button
            type="button"
            aria-label="Minimize window"
            onClick={() => void window.presenceApi?.minimizeWindow()}
            className="flex h-full w-11 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Minus className="size-3.5" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
            onClick={() => void window.presenceApi?.toggleMaximizeWindow()}
            className="flex h-full w-11 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            {isMaximized ? (
              <Copy className="size-3" strokeWidth={1.75} />
            ) : (
              <Square className="size-3" strokeWidth={1.75} />
            )}
          </button>
          <button
            type="button"
            aria-label="Close window"
            onClick={() => void window.presenceApi?.closeWindow()}
            className="flex h-full w-11 items-center justify-center text-muted-foreground transition-colors hover:bg-destructive hover:text-white"
          >
            <X className="size-3.5" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </header>
  );
}
