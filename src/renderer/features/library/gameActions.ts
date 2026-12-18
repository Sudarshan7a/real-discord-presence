import { toastManager } from '@/components/ui/toast';
import type { GameCatalogItem } from '@/features/library/types';
import { useCatalogIconStore } from '@/store/useCatalogIconStore';
import { usePresenceStore } from '@/store/usePresenceStore';
import { useShellStore } from '@/store/useShellStore';

function upsertSavedGameInStore(saved: ReturnType<typeof usePresenceStore.getState>['games'][number]): void {
  const store = usePresenceStore.getState();
  const idx = store.games.findIndex((g) => g.id === saved.id);
  if (idx >= 0) {
    const next = [...store.games];
    next[idx] = saved;
    store.setGames(next);
  } else {
    store.setGames([saved, ...store.games]);
  }
}

export async function openGameInStage(
  item: GameCatalogItem,
  applyDefault = false
): Promise<string | null> {
  const api = window.presenceApi;
  let targetId = item.id;

  if (api) {
    if (item.pack && !item.savedGame) {
      const saved = await api.selectPackIntoLibrary(item.id);
      upsertSavedGameInStore(saved);
      targetId = saved.id;
    } else if (item.id.startsWith('cat:') && !item.savedGame) {
      const cachedIcon = item.clientId
        ? useCatalogIconStore.getState().iconsByAppId[item.clientId]
        : undefined;
      const saved = await api.addCatalogGame({
        id: item.clientId,
        name: item.title,
        aliases: item.aliases,
        iconUrl: item.iconUrl ?? cachedIcon ?? null,
      });
      upsertSavedGameInStore(saved);
      targetId = saved.id;
    }

    if (applyDefault) {
      const snap = await api.turnOn({ gameId: targetId });
      usePresenceStore.getState().applySessionSnapshot(snap);
      toastManager.add({
        id: 'presence-applied',
        type: 'success',
        title: `Playing ${item.title}`,
        description: 'Default Rich Presence pushed to Discord IPC.',
      });
    }
  }

  useShellStore.getState().selectGame(targetId);
  useShellStore.getState().setWorkspace('stage');
  useShellStore.getState().setLibraryViewMode('list');
  return targetId;
}

export async function togglePinGame(item: GameCatalogItem): Promise<void> {
  const api = window.presenceApi;
  if (!api) return;
  const targetId = await openGameInStage(item, false);
  if (!targetId) return;
  await api.updateGame(targetId, { pinned: !item.isPinned });
}
