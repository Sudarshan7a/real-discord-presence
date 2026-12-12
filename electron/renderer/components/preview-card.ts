import type { RendererStore } from '../state/store';
import type { ActivityType, StatusDisplayType } from '../types';

const HEADER_LABELS: Record<ActivityType, string> = {
  0: 'PLAYING A GAME',
  2: 'LISTENING TO',
  3: 'WATCHING',
  5: 'COMPETING IN',
};

const COMPACT_PREFIX: Record<ActivityType, string> = {
  0: 'Playing',
  2: 'Listening to',
  3: 'Watching',
  5: 'Competing in',
};

function formatMmSs(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function resolveCompactName(
  statusDisplayType: StatusDisplayType,
  gameName: string,
  details: string,
  state: string
): string {
  if (statusDisplayType === 1) return state.trim() || gameName;
  if (statusDisplayType === 2) return details.trim() || gameName;
  return gameName;
}

export function mountPreviewCard(store: RendererStore): void {
  const headerEl = document.getElementById('preview-header') as HTMLElement;
  const artEl = document.getElementById('preview-art') as HTMLImageElement;
  const artFallbackEl = document.getElementById('preview-art-fallback') as HTMLElement;
  const smallWrapEl = document.getElementById('preview-small-wrap') as HTMLElement;
  const smallImgEl = document.getElementById('preview-small-art') as HTMLImageElement;
  const titleEl = document.getElementById('preview-game-name') as HTMLElement;
  const detailsEl = document.getElementById('preview-details') as HTMLElement;
  const stateEl = document.getElementById('preview-state') as HTMLElement;
  const timerEl = document.getElementById('preview-timer') as HTMLElement;
  const progressWrapEl = document.getElementById('preview-progress-wrap') as HTMLElement;
  const progressFillEl = document.getElementById('preview-progress-fill') as HTMLElement;
  const buttonsWrapEl = document.getElementById('preview-buttons') as HTMLElement;
  const imageWarnEl = document.getElementById('preview-image-warn') as HTMLElement;
  const compactPrefixEl = document.getElementById('preview-compact-prefix') as HTMLElement;
  const compactTargetEl = document.getElementById('preview-compact-target') as HTMLElement;
  const compactSubEl = document.getElementById('preview-compact-sub') as HTMLElement;

  let lastCheckedImage = '';

  artEl.addEventListener('error', () => {
    artEl.classList.add('hidden');
    artFallbackEl.classList.remove('hidden');
    imageWarnEl.textContent = 'Cover image failed to load locally. Discord may use the default icon.';
    imageWarnEl.classList.remove('hidden');
  });

  smallImgEl.addEventListener('error', () => {
    smallWrapEl.classList.add('hidden');
  });

  async function validateLargeImage(url: string): Promise<void> {
    if (!url || url === lastCheckedImage) return;
    lastCheckedImage = url;
    if (!url.startsWith('https://')) {
      imageWarnEl.classList.add('hidden');
      return;
    }
    try {
      const res = await window.presenceApi.validateAssetUrl(url);
      if (!res.valid && res.warning) {
        imageWarnEl.textContent = res.warning;
        imageWarnEl.classList.remove('hidden');
      } else {
        imageWarnEl.classList.add('hidden');
      }
    } catch {
      // Ignore transient validation failures
    }
  }

  function render(): void {
    const game = store.getSelectedGame();
    const d = store.draft;
    const gameName = game?.customNameOverride?.trim() || game?.name || 'No Game Selected';
    const isLiveThisGame =
      Boolean(game) &&
      store.session?.activeGameId === game?.id &&
      (store.session?.status === 'active' || store.session?.status === 'paused');

    headerEl.textContent = HEADER_LABELS[d.activityType] ?? HEADER_LABELS[0];
    titleEl.textContent = gameName;
    titleEl.classList.toggle('is-link', Boolean(d.largeUrl));

    const detailsText = d.details.trim();
    detailsEl.textContent = detailsText;
    detailsEl.classList.toggle('hidden', !detailsText);
    detailsEl.classList.toggle('is-link', Boolean(d.detailsUrl));

    const partySuffix = d.partyEnabled ? ` (${d.partyCur} of ${d.partyMax})` : '';
    const stateText = d.state.trim() ? `${d.state.trim()}${partySuffix}` : '';
    stateEl.textContent = stateText;
    stateEl.classList.toggle('hidden', !stateText);
    stateEl.classList.toggle('is-link', Boolean(d.stateUrl));

    const coverUrl = game?.iconUrl ?? '';
    artFallbackEl.textContent = gameName.slice(0, 1).toUpperCase() || 'G';
    if (coverUrl.startsWith('https://') || coverUrl.startsWith('data:')) {
      if (artEl.src !== coverUrl) {
        artEl.src = coverUrl;
        void validateLargeImage(coverUrl);
      }
      artEl.classList.remove('hidden');
      artFallbackEl.classList.add('hidden');
    } else {
      artEl.classList.add('hidden');
      artFallbackEl.classList.remove('hidden');
      imageWarnEl.classList.add('hidden');
    }

    const smallSrc = d.smallImage.trim();
    if (smallSrc.startsWith('https://') || smallSrc.startsWith('data:')) {
      if (smallImgEl.src !== smallSrc) smallImgEl.src = smallSrc;
      smallImgEl.title = d.smallText.trim() || 'Badge';
      smallWrapEl.classList.remove('hidden');
    } else {
      smallWrapEl.classList.add('hidden');
    }

    // Timer + progress bar
    progressWrapEl.classList.add('hidden');
    timerEl.classList.remove('hidden');
    if (d.timerMode === 'none') {
      timerEl.classList.add('hidden');
    } else if (d.timerMode === 'progress') {
      const totalSec = Math.max(60, d.countdownMinutes * 60);
      let elapsedSec = 0;
      if (isLiveThisGame && store.session?.startTimestamp) {
        elapsedSec = Math.max(0, Math.floor(Date.now() / 1000) - store.session.startTimestamp);
      }
      const pct = Math.min(100, Math.max(4, Math.round((elapsedSec / totalSec) * 100)));
      progressFillEl.style.width = `${pct}%`;
      progressWrapEl.classList.remove('hidden');
      timerEl.textContent = `${formatMmSs(elapsedSec)} / ${formatMmSs(totalSec)}`;
    } else if (d.timerMode === 'countdown') {
      const remSec =
        isLiveThisGame && store.session?.endTimestamp
          ? Math.max(0, store.session.endTimestamp - Math.floor(Date.now() / 1000))
          : d.countdownMinutes * 60;
      timerEl.textContent = `${formatMmSs(remSec)} left`;
    } else if (d.timerMode === 'offset') {
      const sec =
        isLiveThisGame && store.session?.startTimestamp
          ? Math.max(0, Math.floor(Date.now() / 1000) - store.session.startTimestamp)
          : d.offsetMinutes * 60;
      timerEl.textContent = `${formatMmSs(sec)} elapsed`;
    } else {
      const sec =
        isLiveThisGame && store.session?.startTimestamp
          ? Math.max(0, Math.floor(Date.now() / 1000) - store.session.startTimestamp)
          : 0;
      timerEl.textContent = `${formatMmSs(sec)} elapsed`;
    }

    // Profile buttons
    buttonsWrapEl.textContent = '';
    const activeBtns = d.buttons.filter((b) => b.label.trim() && b.url.trim()).slice(0, 2);
    buttonsWrapEl.classList.toggle('hidden', activeBtns.length === 0);
    for (const btn of activeBtns) {
      const pill = document.createElement('div');
      pill.className = 'dc-button-pill';
      pill.textContent = btn.label.trim();
      buttonsWrapEl.appendChild(pill);
    }

    // Compact member-list row
    compactPrefixEl.textContent = `${COMPACT_PREFIX[d.activityType] ?? 'Playing'} `;
    compactTargetEl.textContent = resolveCompactName(
      d.statusDisplayType,
      gameName,
      d.details,
      d.state
    );
    compactSubEl.textContent = detailsText || stateText || 'Rich Presence active';
  }

  store.subscribe((topics) => {
    if (topics.has('draft') || topics.has('selection') || topics.has('session') || topics.has('games')) {
      render();
    }
  });

  setInterval(() => {
    if (store.session?.status === 'active') render();
  }, 1000);
}
