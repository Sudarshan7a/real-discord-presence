import type { LucideIcon } from 'lucide-react';

export type ActionCategory =
  | 'navigation'
  | 'presence'
  | 'view'
  | 'theme'
  | 'diagnostics';

export type ActionId =
  | 'ui.openCommandPalette'
  | 'ui.toggleSidebar'
  | 'ui.toggleInspector'
  | 'ui.toggleLibraryView'
  | 'ui.openMiniMode'
  | 'ui.startTour'
  | 'presence.toggleManualLock'
  | 'presence.toggleYieldNative'
  | 'presence.clearActive'
  | 'presence.forcePush'
  | 'nav.stage'
  | 'nav.flows'
  | 'nav.roiStudio'
  | 'nav.learn'
  | 'theme.cycle'
  | 'diag.reloadPacks'
  | 'diag.exportDebugBundle';

export interface ActionContext {
  hasActivePresence: boolean;
  hasSelectedGame: boolean;
  isSidebarCollapsed: boolean;
  isInspectorCollapsed: boolean;
  manualLock: boolean;
  yieldToNative: boolean;
  libraryViewMode: 'grid' | 'list';
  activeWorkspace: 'stage' | 'flows' | 'roi-studio' | 'learn' | 'settings';
}

export interface StudioAction {
  id: ActionId;
  label: string;
  keywords?: string[];
  category: ActionCategory;
  icon: LucideIcon;
  shortcut?: string;
  when?: (ctx: ActionContext) => boolean;
  isActive?: (ctx: ActionContext) => boolean;
  execute: (ctx: ActionContext) => void | Promise<void>;
}
