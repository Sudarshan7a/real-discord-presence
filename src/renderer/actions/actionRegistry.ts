import {
  Activity,
  BookOpen,
  Command,
  Compass,
  FileArchive,
  Gamepad2,
  GitBranch,
  LayoutGrid,
  Lock,
  Palette,
  PanelLeft,
  PanelRight,
  PictureInPicture2,
  PowerOff,
  Radio,
  RefreshCw,
  ScanEye,
} from 'lucide-react';
import type { ActionContext, ActionId, StudioAction } from '@/actions/types';
import { toastManager } from '@/components/ui/toast';
import { usePresenceStore } from '@/store/usePresenceStore';
import { useShellStore } from '@/store/useShellStore';
import { type StudioTheme, toAppTheme, useThemeStore } from '@/store/useThemeStore';

const THEME_CYCLE: readonly StudioTheme[] = ['obsidian', 'oled', 'discord-slate'];

export function getActionContext(): ActionContext {
  const p = usePresenceStore.getState();
  const s = useShellStore.getState();
  return {
    hasActivePresence: Boolean(p.activePresence.gameId && p.ipcStatus.status !== 'idle'),
    hasSelectedGame: Boolean(s.selectedGameId),
    isSidebarCollapsed: s.isSidebarCollapsed,
    isInspectorCollapsed: s.isInspectorCollapsed,
    manualLock: p.arbitrator.manualLock,
    yieldToNative: p.arbitrator.yieldToNative,
    libraryViewMode: s.libraryViewMode,
    activeWorkspace: s.activeWorkspace,
  };
}

export const STUDIO_ACTIONS: readonly StudioAction[] = [
  {
    id: 'ui.openCommandPalette',
    label: 'Open Command Palette',
    keywords: ['search', 'jump', 'palette', 'find'],
    category: 'navigation',
    icon: Command,
    shortcut: 'Mod+K',
    execute: () => {
      const s = useShellStore.getState();
      s.setCommandPaletteOpen(!s.isCommandPaletteOpen);
    },
  },
  {
    id: 'ui.toggleSidebar',
    label: 'Toggle Library Sidebar',
    keywords: ['rail', 'games', 'collapse', 'panel'],
    category: 'view',
    icon: PanelLeft,
    shortcut: 'Mod+B',
    isActive: (ctx) => !ctx.isSidebarCollapsed,
    execute: () => useShellStore.getState().requestToggleSidebar(),
  },
  {
    id: 'ui.toggleInspector',
    label: 'Toggle Live Preview',
    keywords: ['inspector', 'discord', 'preview', 'panel'],
    category: 'view',
    icon: PanelRight,
    shortcut: 'Mod+I',
    isActive: (ctx) => !ctx.isInspectorCollapsed,
    execute: () => useShellStore.getState().requestToggleInspector(),
  },
  {
    id: 'ui.toggleLibraryView',
    label: 'Switch Grid / Compact List',
    keywords: ['cover', 'launcher', 'list', 'grid'],
    category: 'view',
    icon: LayoutGrid,
    shortcut: 'Mod+G',
    isActive: (ctx) => ctx.libraryViewMode === 'grid',
    execute: () => useShellStore.getState().toggleLibraryViewMode(),
  },
  {
    id: 'ui.openMiniMode',
    label: 'Pop Out Companion Mini-Mode',
    keywords: ['mini', 'pip', 'compact', 'float'],
    category: 'view',
    icon: PictureInPicture2,
    shortcut: 'Mod+Shift+M',
    execute: async () => {
      const next = !useShellStore.getState().isMiniMode;
      const res = await window.presenceApi?.setMiniMode(next);
      useShellStore.getState().setMiniMode(res?.miniMode ?? next);
    },
  },
  {
    id: 'ui.startTour',
    label: 'Start Guided Onboarding Tour',
    keywords: ['tour', 'onboarding', 'walkthrough', 'guide', 'tutorial'],
    category: 'navigation',
    icon: Compass,
    shortcut: 'F1',
    execute: () => useShellStore.getState().startTour(0),
  },
  {
    id: 'presence.toggleManualLock',
    label: 'Toggle Manual Lock',
    keywords: ['lock', 'override', 'detector', 'freeze'],
    category: 'presence',
    icon: Lock,
    shortcut: 'Mod+Shift+L',
    isActive: (ctx) => ctx.manualLock,
    execute: () => usePresenceStore.getState().toggleManualLock(),
  },
  {
    id: 'presence.toggleYieldNative',
    label: 'Toggle Yield to Native Discord',
    keywords: ['yield', 'native', 'social', 'sdk'],
    category: 'presence',
    icon: Radio,
    shortcut: 'Mod+Shift+Y',
    isActive: (ctx) => ctx.yieldToNative,
    execute: () => usePresenceStore.getState().toggleYieldToNative(),
  },
  {
    id: 'presence.clearActive',
    label: 'Clear Active Presence',
    keywords: ['off', 'stop', 'clear', 'idle'],
    category: 'presence',
    icon: PowerOff,
    shortcut: 'Mod+Shift+Backspace',
    when: (ctx) => ctx.hasActivePresence,
    execute: () => usePresenceStore.getState().clearPresence(),
  },
  {
    id: 'presence.forcePush',
    label: 'Force Sync Presence Now',
    keywords: ['sync', 'push', 'update', 'rpc'],
    category: 'presence',
    icon: Activity,
    shortcut: 'Mod+Enter',
    when: (ctx) => ctx.hasActivePresence || ctx.hasSelectedGame,
    execute: () => usePresenceStore.getState().forcePushSync(),
  },
  {
    id: 'nav.stage',
    label: 'Go to Activity Stage',
    keywords: ['stage', 'composer', 'home'],
    category: 'navigation',
    icon: Gamepad2,
    shortcut: 'Mod+1',
    isActive: (ctx) => ctx.activeWorkspace === 'stage',
    execute: () => useShellStore.getState().setWorkspace('stage'),
  },
  {
    id: 'nav.flows',
    label: 'Go to Session Flow Timeline',
    keywords: ['flow', 'timeline', 'steps', 'auto'],
    category: 'navigation',
    icon: GitBranch,
    shortcut: 'Mod+2',
    isActive: (ctx) => ctx.activeWorkspace === 'flows',
    execute: () => useShellStore.getState().setWorkspace('flows'),
  },
  {
    id: 'nav.roiStudio',
    label: 'Go to Vision ROI Studio',
    keywords: ['ocr', 'roi', 'vision', 'calibration'],
    category: 'navigation',
    icon: ScanEye,
    shortcut: 'Mod+3',
    isActive: (ctx) => ctx.activeWorkspace === 'roi-studio',
    execute: () => useShellStore.getState().setWorkspace('roi-studio'),
  },
  {
    id: 'nav.learn',
    label: 'Open Learning Center & Docs',
    keywords: ['learn', 'docs', 'tutorial', 'manual', 'dots', 'bridge', 'help'],
    category: 'navigation',
    icon: BookOpen,
    shortcut: 'Mod+4',
    isActive: (ctx) => ctx.activeWorkspace === 'learn',
    execute: () => useShellStore.getState().setWorkspace('learn'),
  },
  {
    id: 'theme.cycle',
    label: 'Cycle Studio Theme',
    keywords: ['obsidian', 'oled', 'slate', 'dark', 'theme'],
    category: 'theme',
    icon: Palette,
    shortcut: 'Mod+Shift+T',
    execute: async () => {
      const store = useThemeStore.getState();
      const idx = THEME_CYCLE.indexOf(store.theme);
      const next = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length] ?? 'obsidian';
      store.setTheme(next);
      await window.presenceApi?.updateSettings({ theme: toAppTheme(next) }).catch(() => {});
      toastManager.add({
        id: 'studio-theme-changed',
        type: 'info',
        title: `Theme: ${next === 'oled' ? 'Pure OLED' : next === 'discord-slate' ? 'Discord Slate' : 'Obsidian'}`,
      });
    },
  },
  {
    id: 'diag.reloadPacks',
    label: 'Reload User Packs (%APPDATA%)',
    keywords: ['packs', 'reload', 'refresh', 'appdata'],
    category: 'diagnostics',
    icon: RefreshCw,
    shortcut: 'Mod+Shift+R',
    execute: async () => {
      const res = await window.presenceApi?.reloadPacks();
      if (res) {
        toastManager.add({
          id: 'packs-hot-reload',
          type: 'success',
          title: 'Packs Reloaded',
          description: `${res.count} activity packs active.`,
        });
      }
    },
  },
  {
    id: 'diag.exportDebugBundle',
    label: 'Export Debug Bundle',
    keywords: ['debug', 'bundle', 'logs', 'diagnostics', 'copy'],
    category: 'diagnostics',
    icon: FileArchive,
    execute: async () => {
      const res = await window.presenceApi?.copyDebugBundle();
      if (res?.copied) {
        toastManager.add({
          id: 'debug-bundle-exported',
          type: 'success',
          title: 'Copied Debug Bundle',
          description: 'Sanitized diagnostics copied to clipboard.',
        });
      }
    },
  },
];

export const ACTION_BY_ID: ReadonlyMap<ActionId, StudioAction> = new Map(
  STUDIO_ACTIONS.map((a) => [a.id, a])
);

export async function executeAction(id: ActionId): Promise<void> {
  const action = ACTION_BY_ID.get(id);
  if (!action) return;
  const ctx = getActionContext();
  if (action.when && !action.when(ctx)) return;
  await action.execute(ctx);
}

export function formatShortcutLabel(shortcut?: string): string {
  if (!shortcut) return '';
  return shortcut
    .replace('Mod+', 'Ctrl+')
    .replace('Backspace', '⌫')
    .replace('Enter', '↵');
}
