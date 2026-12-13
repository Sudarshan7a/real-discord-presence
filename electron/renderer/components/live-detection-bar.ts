import type { RendererStore } from '../state/store';
import type { DetectionCluster } from '../types';
import { ICONS, makeIcon, renderIconButtonContent } from '../utils/icons';

const CLUSTER_LABEL: Record<DetectionCluster, string> = {
  A_LOCAL_API: 'Local API',
  B_LOG_TAIL: 'Log Tail',
  C_WINDOW_MOD: 'Window / Bridge',
  D_PASSIVE_OCR: 'Vision OCR',
  E_MANUAL_FLOW: 'Manual',
};

function resolveConfidenceText(store: RendererStore): string {
  const arb = store.arbitrator;
  if (!arb) return 'Ready';
  if (arb.yieldingToNative) return 'Yielded to Native RPC';
  if (arb.manualLocked) return 'Manual Lock Active';
  if (arb.activePriority === 'DETECTOR_TIER_D' && arb.currentState?.cluster === 'D_PASSIVE_OCR') {
    return 'Vision Confirmed (2/2)';
  }
  if (arb.graceExpiresAt && arb.graceExpiresAt > Date.now()) {
    const secs = Math.max(1, Math.round((arb.graceExpiresAt - Date.now()) / 1000));
    return `Focus Grace ${secs}s`;
  }
  if (arb.activeGameId) return 'Live';
  return 'Standby';
}

export function mountLiveDetectionBar(
  store: RendererStore,
  callbacks: { onEnterMiniMode: () => void | Promise<void> }
): void {
  const hostEl = document.getElementById('v3-hud-bar-slot') as HTMLElement;
  if (!hostEl) return;

  let dismissedSuggestionAt = 0;

  function render(): void {
    const arb = store.arbitrator;
    const game = store.getSelectedGame();
    const pack = store.getSelectedPack();

    hostEl.textContent = '';
    if (!game && !arb?.activeGameId) {
      hostEl.classList.add('hidden');
      return;
    }
    hostEl.classList.remove('hidden');

    const bar = document.createElement('div');
    bar.className = 'hud-control-bar';

    // Left: Active Cluster Badge + Confirmation/Grace Status + Elevation Mismatch Pill
    const left = document.createElement('div');
    left.className = 'hud-left';

    const clusterKey: DetectionCluster = arb?.currentState?.cluster ?? pack?.primaryCluster ?? 'E_MANUAL_FLOW';
    const clusterBadge = document.createElement('span');
    clusterBadge.className = 'hud-cluster-badge';
    clusterBadge.appendChild(makeIcon(ICONS.Radio, 12));
    const clusterTxt = document.createElement('span');
    clusterTxt.textContent = CLUSTER_LABEL[clusterKey];
    clusterBadge.appendChild(clusterTxt);
    left.appendChild(clusterBadge);

    const statusPill = document.createElement('span');
    statusPill.className = 'hud-status-pill tabular';
    statusPill.textContent = resolveConfidenceText(store);
    left.appendChild(statusPill);

    if (arb?.elevationMismatch) {
      const elevPill = document.createElement('span');
      elevPill.className = 'hud-warn-pill';
      elevPill.title = 'Discord Desktop is running elevated (Admin). Restart Discord normally or run this launcher as Admin for IPC access.';
      elevPill.appendChild(makeIcon(ICONS.ShieldAlert, 12));
      const eTxt = document.createElement('span');
      eTxt.textContent = 'Admin Mismatch';
      elevPill.appendChild(eTxt);
      left.appendChild(elevPill);
    }

    bar.appendChild(left);

    // Right: Manual Lock + Yield to Native RPC + Companion Mini-Mode
    const right = document.createElement('div');
    right.className = 'hud-actions';

    const manualLocked = arb?.manualLocked ?? false;
    const lockBtn = document.createElement('button');
    lockBtn.type = 'button';
    lockBtn.className = `btn btn-sm ${manualLocked ? 'btn-primary' : 'btn-ghost'}`;
    renderIconButtonContent(
      lockBtn,
      manualLocked ? ICONS.Lock : ICONS.Unlock,
      manualLocked ? 'Manual Locked' : 'Manual Lock',
      12
    );
    lockBtn.addEventListener('click', async () => {
      const next = await window.presenceApi.setManualLock(!manualLocked);
      store.setArbitrator(next);
    });

    const yielding = arb?.yieldingToNative ?? false;
    const yieldBtn = document.createElement('button');
    yieldBtn.type = 'button';
    yieldBtn.className = `btn btn-sm ${yielding ? 'btn-secondary' : 'btn-ghost'}`;
    yieldBtn.title =
      'Yielding clears custom RPC whenever the game provides official Discord Rich Presence, preserving Join buttons, Quests credit, and Checkpoint stats.';
    renderIconButtonContent(
      yieldBtn,
      ICONS.Zap,
      yielding ? 'Yielding to Native' : 'Yield to Native',
      12
    );
    yieldBtn.addEventListener('click', async () => {
      const next = await window.presenceApi.setYieldToNative(!yielding);
      store.setArbitrator(next);
    });

    const miniBtn = document.createElement('button');
    miniBtn.type = 'button';
    miniBtn.className = 'btn btn-ghost btn-sm';
    miniBtn.title = 'Switch to Companion Mini-Mode (360x210)';
    renderIconButtonContent(miniBtn, ICONS.Minimize2, 'Mini', 12);
    miniBtn.addEventListener('click', () => {
      void callbacks.onEnterMiniMode();
    });

    right.append(lockBtn, yieldBtn, miniBtn);
    bar.appendChild(right);
    hostEl.appendChild(bar);

    // Inline native yield note
    if (yielding) {
      const note = document.createElement('div');
      note.className = 'hud-yield-note';
      note.textContent =
        'Yielding to Native RPC — official Join buttons, Discord Quests credit, and Checkpoint stats remain active.';
      hostEl.appendChild(note);
    }

    // Non-intrusive Suggestion Toast when Manual Lock blocks an auto-detected state
    const suggestion = arb?.pendingSuggestion;
    if (suggestion && manualLocked && suggestion.detectedAt > dismissedSuggestionAt) {
      const toast = document.createElement('div');
      toast.className = 'hud-suggestion-toast';

      const msg = document.createElement('span');
      msg.textContent = `Detected: ${suggestion.activityId} (${suggestion.sourceLabel}) — Apply?`;

      const btns = document.createElement('div');
      btns.className = 'hud-toast-btns';

      const applyBtn = document.createElement('button');
      applyBtn.type = 'button';
      applyBtn.className = 'btn btn-primary btn-sm';
      applyBtn.textContent = 'Apply';
      applyBtn.addEventListener('click', async () => {
        const next = await window.presenceApi.applyArbitratorSuggestion();
        store.setArbitrator(next);
      });

      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'btn btn-ghost btn-sm';
      dismissBtn.textContent = 'Dismiss';
      dismissBtn.addEventListener('click', () => {
        dismissedSuggestionAt = suggestion.detectedAt;
        render();
      });

      btns.append(applyBtn, dismissBtn);
      toast.append(msg, btns);
      hostEl.appendChild(toast);
    }
  }

  store.subscribe((topics) => {
    if (topics.has('arbitrator') || topics.has('selection') || topics.has('session') || topics.has('packs')) {
      render();
    }
  });

  setInterval(() => {
    if (store.arbitrator?.graceExpiresAt) render();
  }, 1000);
}
