import { useEffect, useMemo, useState } from 'react';
import { resolveActivityAssetUrl, resolveGameIconUrl } from '@shared/bundled-icons';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@/components/ui/segmented-control';
import {
  buildComposedDraft,
  useComposerDraftStore,
} from '@/features/composer/useComposerDraftStore';
import { DiscordMemberRow } from '@/features/preview/DiscordMemberRow';
import {
  DiscordProfileCard,
  type DiscordProfilePreviewData,
} from '@/features/preview/DiscordProfileCard';
import { ElapsedTimer } from '@/features/preview/ElapsedTimer';
import { resolveActivePack } from '@/features/library/resolveActivePack';
import { useResolvedGameIcon } from '@/hooks/useResolvedGameIcon';
import { usePresenceStore } from '@/store/usePresenceStore';
import { useShellStore } from '@/store/useShellStore';
import {
  type DiscordPreviewTheme,
  useThemeStore,
} from '@/store/useThemeStore';

const PREVIEW_THEMES: Array<{ id: DiscordPreviewTheme; label: string }> = [
  { id: 'ash', label: 'Ash' },
  { id: 'dark', label: 'Dark' },
  { id: 'onyx', label: 'Onyx' },
];

export function DiscordLivePreview() {
  const discordPreviewTheme = useThemeStore((s) => s.discordPreviewTheme);
  const setDiscordPreviewTheme = useThemeStore((s) => s.setDiscordPreviewTheme);

  const selectedGameId = useShellStore((s) => s.selectedGameId);
  const packs = usePresenceStore((s) => s.packs);
  const games = usePresenceStore((s) => s.games);
  const activePresence = usePresenceStore((s) => s.activePresence);
  const ipcStatus = usePresenceStore((s) => s.ipcStatus);

  const draft = useComposerDraftStore();
  const [sourceMode, setSourceMode] = useState<'draft' | 'live'>('draft');
  const [portalAssetsByApp, setPortalAssetsByApp] = useState<
    Record<string, ReadonlyMap<string, string>>
  >({});

  const { pack: selectedPack, savedGame: activeSavedGame } = useMemo(
    () =>
      resolveActivePack({
        selectedGameId,
        activeGameId: activePresence.gameId,
        packs,
        games,
      }),
    [activePresence.gameId, games, packs, selectedGameId]
  );

  const activeAppId = selectedPack?.discordAppId || activeSavedGame?.clientId || '';
  const { iconUrl: lazyResolvedIcon } = useResolvedGameIcon(
    selectedPack?.gameId ?? activePresence.gameId,
    activeAppId || null,
    activeSavedGame?.iconUrl
  );

  useEffect(() => {
    let active = true;
    const api = window.presenceApi;
    if (!api || !activeAppId || portalAssetsByApp[activeAppId]) return;
    void api.listAssetsForApp(activeAppId, false).then((res) => {
      if (!active) return;
      const map = new Map<string, string>();
      for (const entry of res.assets) {
        if (entry.name && entry.previewUrl) map.set(entry.name, entry.previewUrl);
      }
      setPortalAssetsByApp((prev) => (prev[activeAppId] ? prev : { ...prev, [activeAppId]: map }));
    });
    return () => {
      active = false;
    };
  }, [activeAppId, portalAssetsByApp]);

  const resolvedGameIconUrl = useMemo(
    () =>
      lazyResolvedIcon ??
      resolveGameIconUrl(
        selectedPack?.gameId ?? activePresence.gameId,
        activeAppId || null,
        activeSavedGame?.iconUrl
      ),
    [activeAppId, activePresence.gameId, activeSavedGame?.iconUrl, lazyResolvedIcon, selectedPack?.gameId]
  );

  const composed = useMemo(() => {
    if (!selectedPack) return null;
    return buildComposedDraft(
      selectedPack,
      draft,
      Date.now(),
      activePresence.sessionStartedAtMs,
      activePresence.activityStartedAtMs
    );
  }, [
    activePresence.activityStartedAtMs,
    activePresence.sessionStartedAtMs,
    draft,
    selectedPack,
  ]);

  const isDirty = Boolean(
    composed &&
      activePresence.gameId &&
      composed.signature !== draft.lastAppliedSignature
  );

  const useLive = sourceMode === 'live' && Boolean(activePresence.gameId && ipcStatus.connected);
  const portalMap = activeAppId ? portalAssetsByApp[activeAppId] : undefined;

  const resolvedDraftLarge = resolveActivityAssetUrl(
    composed?.payload.assets?.large_image,
    activeAppId || null,
    portalMap,
    resolvedGameIconUrl
  );
  const resolvedDraftSmall = resolveActivityAssetUrl(
    composed?.payload.assets?.small_image,
    activeAppId || null,
    portalMap
  );
  const resolvedLiveLarge = resolveActivityAssetUrl(
    activePresence.largeImageUrl,
    activeAppId || null,
    portalMap,
    resolvedGameIconUrl
  );

  const previewData: DiscordProfilePreviewData = useLive
    ? {
        gameName: activePresence.gameTitle ?? selectedPack?.title ?? 'Discord Activity',
        details: activePresence.details || undefined,
        state: activePresence.state || undefined,
        startMs: activePresence.activityStartedAtMs ?? activePresence.sessionStartedAtMs,
        largeImage: resolvedLiveLarge ?? undefined,
        largeText: activePresence.gameTitle ?? undefined,
      }
    : {
        gameName: selectedPack?.title ?? activePresence.gameTitle ?? 'Select a Game',
        details: composed?.payload.details,
        detailsUrl: composed?.payload.details_url,
        state: composed?.payload.state,
        stateUrl: composed?.payload.state_url,
        partySize: composed?.payload.party?.size,
        soloLocked: composed?.soloLocked,
        startMs: composed?.payload.timestamps?.start
          ? composed.payload.timestamps.start * 1000
          : activePresence.activityStartedAtMs,
        endMs: composed?.payload.timestamps?.end
          ? composed.payload.timestamps.end * 1000
          : null,
        largeImage: resolvedDraftLarge ?? undefined,
        largeText: composed?.payload.assets?.large_text,
        largeUrl: composed?.payload.large_url,
        smallImage: resolvedDraftSmall ?? undefined,
        smallText: composed?.payload.assets?.small_text,
        smallUrl: composed?.payload.small_url,
        buttons: composed?.payload.buttons,
      };

  const coalescerRemSec =
    ipcStatus.coalescingUntilMs && ipcStatus.coalescingUntilMs > Date.now()
      ? Math.ceil((ipcStatus.coalescingUntilMs - Date.now()) / 1000)
      : 0;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          Discord Preview
        </span>

        <SegmentedControl size="sm" aria-label="Discord preview theme">
          {PREVIEW_THEMES.map((t) => (
            <SegmentedControlItem
              key={t.id}
              aria-pressed={discordPreviewTheme === t.id}
              data-selected={discordPreviewTheme === t.id ? '' : undefined}
              onClick={() => setDiscordPreviewTheme(t.id)}
            >
              {t.label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-3 p-3">
          {isDirty ? (
            <div className="flex items-center justify-between rounded-md border border-border bg-card/60 px-2.5 py-1.5">
              <span className="text-[11px] text-muted-foreground">Preview Source</span>
              <SegmentedControl size="sm">
                <SegmentedControlItem
                  aria-pressed={sourceMode === 'draft'}
                  data-selected={sourceMode === 'draft' ? '' : undefined}
                  onClick={() => setSourceMode('draft')}
                >
                  Staged Draft
                </SegmentedControlItem>
                <SegmentedControlItem
                  aria-pressed={sourceMode === 'live'}
                  data-selected={sourceMode === 'live' ? '' : undefined}
                  onClick={() => setSourceMode('live')}
                >
                  Live on Discord
                </SegmentedControlItem>
              </SegmentedControl>
            </div>
          ) : null}

          <div
            data-discord-theme={discordPreviewTheme}
            data-slot="discord-preview-scope"
            className="flex flex-col gap-3 rounded-xl border border-[var(--preview-border)] bg-[var(--preview-surface)] p-3 font-sans"
          >
            <div>
              <div className="mb-1.5 text-[10px] font-semibold tracking-wide text-[var(--preview-text-muted)] uppercase">
                Member List Row
              </div>
              <DiscordMemberRow
                gameName={previewData.gameName}
                gameIconUrl={resolvedGameIconUrl}
                details={previewData.details}
                state={previewData.state}
                statusDisplayType={useLive ? 0 : draft.statusDisplayType}
                hasRichMetadata={Boolean(previewData.details || previewData.partySize)}
              />
            </div>

            <div>
              <div className="mb-1.5 text-[10px] font-semibold tracking-wide text-[var(--preview-text-muted)] uppercase">
                Profile Activity Card
              </div>
              <DiscordProfileCard data={previewData} />
            </div>
          </div>

          {/* Split Timers Inspector Pill */}
          <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-card/50 p-2.5 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Session Timer</span>
              <ElapsedTimer startMs={activePresence.sessionStartedAtMs} compact />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Activity Timer</span>
              <ElapsedTimer startMs={activePresence.activityStartedAtMs} compact />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">IPC Coalescer</span>
              <Badge variant="outline" size="sm" className="font-mono text-[10px] tabular-nums">
                {coalescerRemSec > 0 ? `Next flush in ${coalescerRemSec}s` : 'Ready'}
              </Badge>
            </div>
          </div>
        </div>
      </ScrollArea>
    </div>
  );
}
