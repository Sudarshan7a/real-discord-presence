import { lazy, Suspense, useEffect, useState } from 'react';
import { useGlobalHotkeys } from '@/actions/useGlobalHotkeys';
import { StatusBarSlot } from '@/components/shell/StatusBarSlot';
import { StudioShell } from '@/components/shell/StudioShell';
import { Titlebar } from '@/components/shell/Titlebar';
import { useShellStore } from '@/store/useShellStore';

const LiveSignalInspector = lazy(() =>
  import('@/components/live-signal-inspector').then((m) => ({ default: m.LiveSignalInspector }))
);
const CommandPalette = lazy(() =>
  import('@/features/command/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const CompanionMiniWindow = lazy(() =>
  import('@/features/mini/CompanionMiniWindow').then((m) => ({ default: m.CompanionMiniWindow }))
);
const OnboardingTour = lazy(() =>
  import('@/features/onboarding/OnboardingTour').then((m) => ({ default: m.OnboardingTour }))
);
const SettingsDialog = lazy(() =>
  import('@/features/settings/SettingsDialog').then((m) => ({ default: m.SettingsDialog }))
);
const DsWorkbench = lazy(() =>
  import('@/features/workbench/DsWorkbench').then((m) => ({ default: m.DsWorkbench }))
);
const SetupHealthWizard = lazy(() =>
  import('@/features/wizards/SetupHealthWizard').then((m) => ({ default: m.SetupHealthWizard }))
);

function useHashRoute(): string {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onHash = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return hash;
}

export function App() {
  const hash = useHashRoute();
  const isMini = hash === '#/mini';
  const settingsOpen = useShellStore((s) => s.isSettingsOpen);
  const setSettingsOpen = useShellStore((s) => s.setSettingsOpen);
  const inspectorOpen = useShellStore((s) => s.isSignalInspectorOpen);
  const setInspectorOpen = useShellStore((s) => s.setSignalInspectorOpen);
  const paletteOpen = useShellStore((s) => s.isCommandPaletteOpen);
  const activeWizard = useShellStore((s) => s.activeWizard);
  const isTourOpen = useShellStore((s) => s.isTourOpen);

  useGlobalHotkeys();

  useEffect(() => {
    const onToggleInspector = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        useShellStore.getState().toggleSignalInspector();
      }
    };
    window.addEventListener('keydown', onToggleInspector);
    return () => window.removeEventListener('keydown', onToggleInspector);
  }, []);

  useEffect(() => {
    if (isMini) {
      document.documentElement.dataset.density = 'mini';
    }
  }, [isMini]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        window.location.hash = window.location.hash === '#/workbench' ? '' : '#/workbench';
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (isMini) {
    return (
      <Suspense fallback={null}>
        <CompanionMiniWindow />
      </Suspense>
    );
  }

  if (import.meta.env.DEV && hash === '#/workbench') {
    return (
      <>
        <Titlebar />
        <Suspense fallback={null}>
          <DsWorkbench />
        </Suspense>
      </>
    );
  }

  return (
    <>
      <Titlebar />
      <StudioShell />
      <StatusBarSlot onOpenSettings={() => setSettingsOpen(true)} />
      <Suspense fallback={null}>
        {inspectorOpen ? (
          <LiveSignalInspector open={inspectorOpen} onClose={() => setInspectorOpen(false)} />
        ) : null}
        {paletteOpen ? <CommandPalette /> : null}
        {activeWizard ? <SetupHealthWizard /> : null}
        {settingsOpen ? <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} /> : null}
        {isTourOpen ? <OnboardingTour /> : null}
      </Suspense>
    </>
  );
}
