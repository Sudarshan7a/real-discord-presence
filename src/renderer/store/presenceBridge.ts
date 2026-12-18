import type { GameDossier } from '@shared/dossier-schema';
import { dossierToActivityPack } from '@shared/pack-fallback';
import type { GameActivityPack } from '@shared/pack-schema';
import { toastManager } from '@/components/ui/toast';
import { type PendingDetectionOffer, usePresenceStore } from '@/store/usePresenceStore';

function mergeCuratedPacksWithDossiers(
  packs: readonly GameActivityPack[],
  dossiers: readonly GameDossier[]
): GameActivityPack[] {
  const seen = new Set(packs.map((p) => p.gameId));
  const extra = dossiers
    .filter((d) => !seen.has(d.packId))
    .map((d) => dossierToActivityPack(d));
  return [...packs, ...extra];
}
import { useShellStore } from '@/store/useShellStore';
import { useThemeStore } from '@/store/useThemeStore';

function showDetectionOfferToast(offer: PendingDetectionOffer): void {
  toastManager.add({
    id: 'presence-detected-offer',
    type: 'info',
    title: `Detected: ${offer.gameTitle}`,
    description: `${offer.activityLabel} · Cluster ${offer.cluster}`,
    actionProps: {
      children: 'Apply',
      onClick: () => {
        void usePresenceStore.getState().acceptOffer(offer.id);
      },
    },
  });
}

export function mountPresenceBridge(): () => void {
  const api = window.presenceApi;
  let disposed = false;

  const setFocusDataset = (focused: boolean) => {
    document.documentElement.dataset.windowFocused = focused ? 'true' : 'false';
  };
  setFocusDataset(document.hasFocus());

  const onDomFocus = () => setFocusDataset(true);
  const onDomBlur = () => setFocusDataset(false);
  window.addEventListener('focus', onDomFocus);
  window.addEventListener('blur', onDomBlur);

  if (!api) {
    usePresenceStore.getState().markHydrated();
    return () => {
      disposed = true;
      window.removeEventListener('focus', onDomFocus);
      window.removeEventListener('blur', onDomBlur);
    };
  }

  let lastAnnouncedOfferId: string | null = null;
  const syncOfferToast = () => {
    if (disposed) return;
    const offer = usePresenceStore.getState().pendingOffer;
    if (offer && offer.id !== lastAnnouncedOfferId) {
      lastAnnouncedOfferId = offer.id;
      showDetectionOfferToast(offer);
    } else if (!offer) {
      lastAnnouncedOfferId = null;
    }
  };

  let cachedDossiers: GameDossier[] = [];

  void Promise.all([
    api.getSession(),
    api.getArbitratorState(),
    api.getGames(true),
    api.listPacks(),
    api.listDossiers ? api.listDossiers().catch(() => []) : Promise.resolve([]),
    api.getSettings(),
    api.isWindowMaximized(),
  ])
    .then(([session, arbitrator, games, packs, dossiers, settings, maxState]) => {
      if (disposed) return;
      cachedDossiers = dossiers;
      const store = usePresenceStore.getState();
      store.setGames(games);
      store.setPacks(mergeCuratedPacksWithDossiers(packs, dossiers));
      store.applySessionSnapshot(session);
      store.applyArbitratorSnapshot(arbitrator);
      store.markHydrated();

      useThemeStore.getState().syncFromAppTheme(settings.theme);
      useShellStore.getState().setMaximized(maxState.maximized);

      const shell = useShellStore.getState();
      if (!shell.selectedGameId && games[0]) {
        shell.selectGame(games[0].id);
      }
      syncOfferToast();
    })
    .catch(() => {
      if (!disposed) {
        usePresenceStore.getState().markHydrated();
      }
    });

  const unsubSession = api.onSessionChange((snap) => {
    if (disposed) return;
    usePresenceStore.getState().applySessionSnapshot(snap);
  });

  const unsubArbitrator = api.onArbitratorChange((snap) => {
    if (disposed) return;
    usePresenceStore.getState().applyArbitratorSnapshot(snap);
    syncOfferToast();
  });

  const unsubGames = api.onGamesUpdated(() => {
    if (disposed) return;
    void api.getGames(true).then((games) => {
      if (!disposed) usePresenceStore.getState().setGames(games);
    });
  });

  const unsubPacks = api.onPacksReloaded(() => {
    if (disposed) return;
    void api.listPacks().then((packs) => {
      if (disposed) return;
      const merged = mergeCuratedPacksWithDossiers(packs, cachedDossiers);
      usePresenceStore.getState().setPacks(merged, true);
      toastManager.add({
        id: 'packs-hot-reload',
        type: 'success',
        title: 'User Packs Reloaded',
        description: `${merged.length} packs active from registry.`,
      });
    });
  });

  const unsubFocus = api.onWindowFocusChange((focused) => {
    if (!disposed) setFocusDataset(focused);
  });

  const unsubMaximized = api.onWindowMaximizedChange((maximized) => {
    if (!disposed) useShellStore.getState().setMaximized(maximized);
  });

  return () => {
    disposed = true;
    window.removeEventListener('focus', onDomFocus);
    window.removeEventListener('blur', onDomBlur);
    unsubSession();
    unsubArbitrator();
    unsubGames();
    unsubPacks();
    unsubFocus();
    unsubMaximized();
  };
}
