import type { RendererStore } from '../state/store';
import type { ActivityType, StatusDisplayType } from '../types';
import { ICONS, makeIcon } from '../utils/icons';
import { createPillarBadge } from './activity-stage-composer';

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

const DISPLAY_MODE_LABEL: Record<StatusDisplayType, string> = {
  0: 'Display 0: Name',
  1: 'Display 1: State',
  2: 'Display 2: Details',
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

function detectAnimatedFormat(url: string): string | null {
  const lower = url.toLowerCase();
  if (lower.includes('.webp')) return 'ANIMATED WEBP';
  if (lower.includes('.avif')) return 'ANIMATED AVIF';
  if (lower.includes('.gif')) return 'ANIMATED GIF';
  return null;
}

function renderLinkRow(el: HTMLElement, text: string, url: string): void {
  el.textContent = '';
  el.classList.toggle('hidden', !text);
  el.classList.toggle('is-link', Boolean(url));
  if (!text) return;

  const span = document.createElement('span');
  span.textContent = text;
  el.appendChild(span);

  if (url) {
    el.title = `Clickable link: ${url}`;
    const ico = makeIcon(ICONS.ExternalLink, 11, 'ui-icon dc-link-icon');
    el.appendChild(ico);
  } else {
    el.title = '';
  }
}

export function mountDualLivePreview(store: RendererStore): void {
  const headerEl = document.getElementById('preview-header') as HTMLElement;
  const artEl = document.getElementById('preview-art') as HTMLImageElement;
  const artFallbackEl = document.getElementById('preview-art-fallback') as HTMLElement;
  const artWrapEl = artEl?.parentElement as HTMLElement;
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

  let animatedBadgeEl = document.getElementById('preview-animated-badge') as HTMLElement | null;
  if (!animatedBadgeEl && artWrapEl) {
    animatedBadgeEl = document.createElement('span');
    animatedBadgeEl.id = 'preview-animated-badge';
    animatedBadgeEl.className = 'dc-animated-badge hidden';
    artWrapEl.appendChild(animatedBadgeEl);
  }

  let pillarsHostEl = document.getElementById('preview-pillars-row') as HTMLElement | null;
  if (!pillarsHostEl && headerEl?.parentElement) {
    pillarsHostEl = document.createElement('div');
    pillarsHostEl.id = 'preview-pillars-row';
    pillarsHostEl.className = 'pillar-row hidden';
    headerEl.parentElement.insertBefore(pillarsHostEl, headerEl.nextSibling);
  }

  const compactLabelEl = document.querySelector('.compact-label') as HTMLElement | null;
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
      // Ignore transient network errors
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
    renderLinkRow(titleEl, gameName, d.largeUrl.trim());
    renderLinkRow(detailsEl, d.details.trim(), d.detailsUrl.trim());

    const partySuffix = d.partyEnabled ? ` (${d.partyCur} of ${d.partyMax})` : '';
    const stateText = d.state.trim() ? `${d.state.trim()}${partySuffix}` : '';
    renderLinkRow(stateEl, stateText, d.stateUrl.trim());

    if (pillarsHostEl) {
      pillarsHostEl.textContent = '';
      pillarsHostEl.classList.toggle('hidden', store.activePillars.length === 0);
      for (const p of store.activePillars) {
        pillarsHostEl.appendChild(createPillarBadge(p));
      }
    }

    const coverUrl = d.largeUrl.trim().startsWith('https://') ? d.largeUrl.trim() : (game?.iconUrl ?? '');
    artFallbackEl.textContent = gameName.slice(0, 1).toUpperCase() || 'G';
    if (coverUrl.startsWith('https://') || coverUrl.startsWith('data:')) {
      if (artEl.src !== coverUrl) {
        artEl.src = coverUrl;
        void validateLargeImage(coverUrl);
      }
      artEl.classList.remove('hidden');
      artFallbackEl.classList.add('hidden');
      const animFmt = detectAnimatedFormat(coverUrl);
      if (animatedBadgeEl) {
        animatedBadgeEl.textContent = animFmt ?? '';
        animatedBadgeEl.classList.toggle('hidden', !animFmt);
      }
    } else {
      artEl.classList.add('hidden');
      artFallbackEl.classList.remove('hidden');
      imageWarnEl.classList.add('hidden');
      animatedBadgeEl?.classList.add('hidden');
    }

    const smallSrc = d.smallImage.trim();
    if (smallSrc.startsWith('https://') || smallSrc.startsWith('data:')) {
      if (smallImgEl.src !== smallSrc) smallImgEl.src = smallSrc;
      smallImgEl.title = d.smallText.trim() || 'Badge';
      smallWrapEl.classList.remove('hidden');
    } else {
      smallWrapEl.classList.add('hidden');
    }

    progressWrapEl.classList.add('hidden');
    timerEl.classList.remove('hidden');
    if (d.timerMode === 'none') {
      timerEl.classList.add('hidden');
    } else if (d.timerMode === 'progress') {
      const totalSec = Math.max(60, d.countdownMinutes * 60);
      const elapsedSec =
        isLiveThisGame && store.session?.startTimestamp
          ? Math.max(0, Math.floor(Date.now() / 1000) - store.session.startTimestamp)
          : 0;
      progressFillEl.style.width = `${Math.min(100, Math.max(4, Math.round((elapsedSec / totalSec) * 100)))}%`;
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

    buttonsWrapEl.textContent = '';
    const activeBtns = d.buttons.filter((b) => b.label.trim() && b.url.trim()).slice(0, 2);
    buttonsWrapEl.classList.toggle('hidden', activeBtns.length === 0);
    for (const btn of activeBtns) {
      const pill = document.createElement('div');
      pill.className = 'dc-button-pill';
      pill.title = btn.url.trim();
      pill.append(btn.label.trim(), makeIcon(ICONS.ExternalLink, 11));
      buttonsWrapEl.appendChild(pill);
    }

    if (compactLabelEl) {
      compactLabelEl.textContent = `Member List Row · ${DISPLAY_MODE_LABEL[d.statusDisplayType] ?? DISPLAY_MODE_LABEL[0]}`;
    }
    compactPrefixEl.textContent = `${COMPACT_PREFIX[d.activityType] ?? 'Playing'} `;
    compactTargetEl.textContent = resolveCompactName(d.statusDisplayType, gameName, d.details, d.state);
    compactSubEl.textContent = d.statusDisplayType === 2 ? stateText || gameName : d.details.trim() || stateText || 'Rich Presence active';
  }

  store.subscribe((topics) => {
    if (
      topics.has('draft') ||
      topics.has('selection') ||
      topics.has('session') ||
      topics.has('games') ||
      topics.has('composer')
    ) {
      render();
    }
  });

  setInterval(() => {
    if (store.session?.status === 'active') render();
  }, 1000);
}
