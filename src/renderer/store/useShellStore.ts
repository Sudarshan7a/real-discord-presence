import { create } from 'zustand';

export type WorkspaceView = 'stage' | 'flows' | 'roi-studio' | 'learn' | 'settings';
export type LibraryViewMode = 'grid' | 'list';
export type WizardId = 'valve-gsi' | 'forza-loopback' | 'elevation-parity';
export type LearnTabId = 'guide' | 'under-the-hood' | 'functions' | 'discord-changes';

interface ShellPersisted {
  activeWorkspace?: WorkspaceView;
  libraryViewMode?: LibraryViewMode;
  selectedGameId?: string | null;
  isSidebarCollapsed?: boolean;
  isInspectorCollapsed?: boolean;
  hasDismissedWelcomeBanner?: boolean;
}

interface ShellState {
  activeWorkspace: WorkspaceView;
  libraryViewMode: LibraryViewMode;
  selectedGameId: string | null;
  isSidebarCollapsed: boolean;
  isInspectorCollapsed: boolean;
  isCommandPaletteOpen: boolean;
  isMaximized: boolean;
  isMiniMode: boolean;
  isSignalInspectorOpen: boolean;
  isSettingsOpen: boolean;
  isTourOpen: boolean;
  tourStepIndex: number;
  hasDismissedWelcomeBanner: boolean;
  activeLearnTab: LearnTabId;
  activeWizard: WizardId | null;

  setWorkspace: (view: WorkspaceView) => void;
  setActiveLearnTab: (tab: LearnTabId) => void;
  startTour: (stepIndex?: number) => void;
  closeTour: () => void;
  setTourStepIndex: (index: number) => void;
  dismissWelcomeBanner: () => void;
  setLibraryViewMode: (mode: LibraryViewMode) => void;
  toggleLibraryViewMode: () => void;
  selectGame: (gameId: string | null) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setInspectorCollapsed: (collapsed: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setMaximized: (maximized: boolean) => void;
  setMiniMode: (mini: boolean) => void;
  setSignalInspectorOpen: (open: boolean) => void;
  toggleSignalInspector: () => void;
  setSettingsOpen: (open: boolean) => void;
  setActiveWizard: (wizard: WizardId | null) => void;
  registerPanelControllers: (fns: {
    toggleSidebar: () => void;
    toggleInspector: () => void;
  } | null) => void;
  requestToggleSidebar: () => void;
  requestToggleInspector: () => void;
}

const STORAGE_KEY = 'gpe:shell-state:v1';

function readPersisted(): ShellPersisted {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ShellPersisted) : {};
  } catch {
    return {};
  }
}

function writePersisted(s: ShellState): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        activeWorkspace: s.activeWorkspace,
        libraryViewMode: s.libraryViewMode,
        selectedGameId: s.selectedGameId,
        isSidebarCollapsed: s.isSidebarCollapsed,
        isInspectorCollapsed: s.isInspectorCollapsed,
        hasDismissedWelcomeBanner: s.hasDismissedWelcomeBanner,
      } satisfies ShellPersisted)
    );
  } catch {
    // Ignore storage errors
  }
}

let panelControllers: { toggleSidebar: () => void; toggleInspector: () => void } | null = null;
const initial = readPersisted();

export const useShellStore = create<ShellState>((set, get) => ({
  activeWorkspace: initial.activeWorkspace ?? 'stage',
  libraryViewMode: initial.libraryViewMode ?? 'list',
  selectedGameId: initial.selectedGameId ?? null,
  isSidebarCollapsed: initial.isSidebarCollapsed ?? false,
  isInspectorCollapsed: initial.isInspectorCollapsed ?? false,
  isCommandPaletteOpen: false,
  isMaximized: false,
  isMiniMode: false,
  isSignalInspectorOpen: false,
  isSettingsOpen: false,
  isTourOpen: false,
  tourStepIndex: 0,
  hasDismissedWelcomeBanner: initial.hasDismissedWelcomeBanner ?? false,
  activeLearnTab: 'guide',
  activeWizard: null,

  setWorkspace: (activeWorkspace) => {
    set({ activeWorkspace });
    writePersisted(get());
  },

  setActiveLearnTab: (activeLearnTab) => set({ activeLearnTab }),

  startTour: (stepIndex = 0) =>
    set({ isTourOpen: true, tourStepIndex: Math.max(0, stepIndex) }),

  closeTour: () => set({ isTourOpen: false }),

  setTourStepIndex: (index) => set({ tourStepIndex: Math.max(0, index) }),

  dismissWelcomeBanner: () => {
    set({ hasDismissedWelcomeBanner: true });
    writePersisted(get());
  },

  setLibraryViewMode: (libraryViewMode) => {
    set({ libraryViewMode });
    writePersisted(get());
  },

  toggleLibraryViewMode: () => {
    const next = get().libraryViewMode === 'grid' ? 'list' : 'grid';
    set({ libraryViewMode: next });
    writePersisted(get());
  },

  selectGame: (selectedGameId) => {
    set({ selectedGameId });
    writePersisted(get());
  },

  setSidebarCollapsed: (isSidebarCollapsed) => {
    if (get().isSidebarCollapsed === isSidebarCollapsed) return;
    set({ isSidebarCollapsed });
    writePersisted(get());
  },

  setInspectorCollapsed: (isInspectorCollapsed) => {
    if (get().isInspectorCollapsed === isInspectorCollapsed) return;
    set({ isInspectorCollapsed });
    writePersisted(get());
  },

  setCommandPaletteOpen: (isCommandPaletteOpen) => set({ isCommandPaletteOpen }),
  setMaximized: (isMaximized) => set({ isMaximized }),
  setMiniMode: (isMiniMode) => set({ isMiniMode }),
  setSignalInspectorOpen: (isSignalInspectorOpen) => set({ isSignalInspectorOpen }),
  toggleSignalInspector: () => set((s) => ({ isSignalInspectorOpen: !s.isSignalInspectorOpen })),
  setSettingsOpen: (isSettingsOpen) => set({ isSettingsOpen }),
  setActiveWizard: (activeWizard) => set({ activeWizard }),

  registerPanelControllers: (fns) => {
    panelControllers = fns;
  },

  requestToggleSidebar: () => {
    panelControllers?.toggleSidebar();
  },

  requestToggleInspector: () => {
    panelControllers?.toggleInspector();
  },
}));
