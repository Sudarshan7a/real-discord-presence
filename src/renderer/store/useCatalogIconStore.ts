import { create } from 'zustand';
import { BUNDLED_APP_ICONS_BY_APP_ID, repairDiscordAppId } from '@shared/bundled-icons';

interface CatalogIconStoreState {
  iconsByAppId: Record<string, string | null>;
  brokenUrls: Record<string, true>;
  requestIcon: (appId?: string | null) => void;
  markBroken: (url?: string | null) => void;
}

const queuedAppIds: string[] = [];
const queuedOrInFlight = new Set<string>();
let activeWorkers = 0;
const MAX_CONCURRENT_REQUESTS = 4;

function pumpQueue(
  onResolved: (appId: string, url: string | null) => void
): void {
  const api = window.presenceApi;
  if (!api?.resolveCatalogIcon) return;

  while (activeWorkers < MAX_CONCURRENT_REQUESTS && queuedAppIds.length > 0) {
    const nextAppId = queuedAppIds.shift()!;
    activeWorkers++;
    void api
      .resolveCatalogIcon(nextAppId)
      .then((url) => {
        const clean = typeof url === 'string' && url.startsWith('https://') ? url : null;
        onResolved(nextAppId, clean);
      })
      .catch(() => {
        onResolved(nextAppId, null);
      })
      .finally(() => {
        activeWorkers--;
        queuedOrInFlight.delete(nextAppId);
        pumpQueue(onResolved);
      });
  }
}

export const useCatalogIconStore = create<CatalogIconStoreState>((set, get) => ({
  iconsByAppId: {},
  brokenUrls: {},

  requestIcon: (rawAppId) => {
    const appId = repairDiscordAppId(rawAppId);
    if (!/^\d{17,20}$/.test(appId)) return;
    if (BUNDLED_APP_ICONS_BY_APP_ID[appId]) return;
    if (appId in get().iconsByAppId) return;
    if (queuedOrInFlight.has(appId)) return;

    queuedOrInFlight.add(appId);
    queuedAppIds.push(appId);
    pumpQueue((resolvedId, url) => {
      set((state) => {
        if (state.iconsByAppId[resolvedId] === url) return state;
        return {
          iconsByAppId: { ...state.iconsByAppId, [resolvedId]: url },
        };
      });
    });
  },

  markBroken: (rawUrl) => {
    const clean = rawUrl?.trim();
    if (!clean) return;
    if (get().brokenUrls[clean]) return;
    set((state) => ({
      brokenUrls: { ...state.brokenUrls, [clean]: true },
    }));
  },
}));
