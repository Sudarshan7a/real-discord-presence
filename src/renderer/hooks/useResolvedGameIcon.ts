import { useEffect } from 'react';
import { repairDiscordAppId, resolveGameIconUrl } from '@shared/bundled-icons';
import { useCatalogIconStore } from '@/store/useCatalogIconStore';

/**
 * Resolves a verified HTTPS icon URL for any game (bundled, explicit, or lazy
 * on-demand `/rpc` lookup for 25k Discord catalog titles) and automatically
 * suppresses broken CDN URLs once `markBroken` is invoked from `<img onError>`.
 */
export function useResolvedGameIcon(
  gameId?: string | null,
  clientId?: string | null,
  explicitIconUrl?: string | null
): {
  iconUrl: string | null;
  reportError: () => void;
} {
  const cleanAppId = repairDiscordAppId(clientId);
  const cachedIcon = useCatalogIconStore((s) =>
    cleanAppId ? s.iconsByAppId[cleanAppId] : undefined
  );
  const brokenUrls = useCatalogIconStore((s) => s.brokenUrls);
  const requestIcon = useCatalogIconStore((s) => s.requestIcon);
  const markBroken = useCatalogIconStore((s) => s.markBroken);

  const candidate =
    resolveGameIconUrl(gameId, cleanAppId, explicitIconUrl) ?? cachedIcon ?? null;
  const isBroken = Boolean(candidate && brokenUrls[candidate]);
  const iconUrl = isBroken ? null : candidate;

  useEffect(() => {
    if (!candidate && /^\d{17,20}$/.test(cleanAppId)) {
      requestIcon(cleanAppId);
    }
  }, [candidate, cleanAppId, requestIcon]);

  return {
    iconUrl,
    reportError: () => {
      if (candidate) markBroken(candidate);
    },
  };
}
