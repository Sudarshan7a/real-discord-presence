import { useEffect, useState } from 'react';
import { useGlobalHotkeys } from '@/actions/useGlobalHotkeys';
import { LiveSignalInspector } from '@/components/live-signal-inspector';
import { StatusBarSlot } from '@/components/shell/StatusBarSlot';
import { StudioShell } from '@/components/shell/StudioShell';
import { Titlebar } from '@/components/shell/Titlebar';
import { CommandPalette } from '@/features/command/CommandPalette';
import { CompanionMiniWindow } from '@/features/mini/CompanionMiniWindow';
import { OnboardingTour } from '@/features/onboarding/OnboardingTour';
import { SettingsDialog } from '@/features/settings/SettingsDialog';
import { DsWorkbench } from '@/features/workbench/DsWorkbench';
import { SetupHealthWizard } from '@/features/wizards/SetupHealthWizard';
import { useShellStore } from '@/store/useShellStore';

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
    return <CompanionMiniWindow />;
  }

  if (import.meta.env.DEV && hash === '#/workbench') {
    return (
      <>
        <Titlebar />
        <DsWorkbench />
      </>
    );
  }

  return (
    <>
      <Titlebar />
      <StudioShell />
      <StatusBarSlot onOpenSettings={() => setSettingsOpen(true)} />
      <LiveSignalInspector open={inspectorOpen} onClose={() => setInspectorOpen(false)} />
      <CommandPalette />
      <SetupHealthWizard />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      <OnboardingTour />
    </>
  );
}
