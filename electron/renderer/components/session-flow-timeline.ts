import { SessionFlowEngine, type FlowStepSnapshot } from '../../../src/core/session-flow-engine';
import type { RendererStore } from '../state/store';
import type { GameActivityPack } from '../types';
import { ICONS, makeIcon, renderIconButtonContent } from '../utils/icons';
import { enableAutoAnimate } from '../utils/motion';

function formatDurationMs(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function mountSessionFlowTimeline(store: RendererStore): {
  nextStep: () => void;
} {
  const hostEl = document.getElementById('v3-flow-timeline-slot') as HTMLElement;
  const engine = new SessionFlowEngine();
  let loadedPackId: string | null = null;
  let loadedFlowId: string | null = null;
  let dragFromIndex: number | null = null;
  let progressBarEl: HTMLElement | null = null;
  let progressTextEl: HTMLElement | null = null;

  async function applyStepToComposer(
    pack: GameActivityPack,
    step: FlowStepSnapshot['steps'][number]
  ): Promise<void> {
    store.selectedPackActivityId = step.activityId;
    store.packSlotOverrides = { ...step.slotOverrides };
    const res = await window.presenceApi.composePackActivity({
      gameId: pack.gameId,
      activityId: step.activityId,
      slotOverrides: step.slotOverrides,
    });
    if (!res) return;
    store.packSlotOverrides = res.resolvedSlots;
    const act = pack.activities.find((a) => a.id === step.activityId);
    store.activePillars = act ? [...act.socialPillars] : [];
    const party = res.payload.party?.size;
    store.updateDraft({
      presetId: step.activityId,
      activityType: res.payload.type,
      statusDisplayType: res.payload.status_display_type ?? act?.statusDisplayType ?? 0,
      details: res.payload.details ?? '',
      state: res.payload.state ?? '',
      partyEnabled: Boolean(party),
      partyCur: party ? party[0] : 1,
      partyMax: party ? party[1] : store.draft.partyMax,
    });
    store.emit('composer');

    if (store.session?.status === 'active' && store.session.activeGameId) {
      await window.presenceApi
        .updateActivity({
          details: res.payload.details ?? '',
          state: res.payload.state ?? '',
          activityType: res.payload.type,
          statusDisplayType: res.payload.status_display_type ?? act?.statusDisplayType ?? 0,
          partySize: party,
        })
        .catch(() => {});
    }
  }

  engine.setOnStepApply((step) => {
    const pack = store.getSelectedPack();
    if (pack) {
      void applyStepToComposer(pack, step);
    }
    render();
  });

  function syncFlowFromPack(pack: GameActivityPack | undefined): void {
    if (!pack || pack.sessionFlows.length === 0) {
      engine.stop();
      engine.loadFlow([]);
      loadedPackId = pack?.gameId ?? null;
      loadedFlowId = null;
      return;
    }
    if (loadedPackId === pack.gameId) return;
    loadedPackId = pack.gameId;
    const firstFlow = pack.sessionFlows[0];
    if (firstFlow) {
      loadedFlowId = firstFlow.id;
      engine.loadFlow(firstFlow.steps);
    }
  }

  function render(): void {
    const pack = store.getSelectedPack();
    if (!hostEl) return;
    syncFlowFromPack(pack);

    hostEl.textContent = '';
    if (!pack || pack.sessionFlows.length === 0) {
      hostEl.classList.add('hidden');
      return;
    }
    hostEl.classList.remove('hidden');

    const snap = engine.getSnapshot();
    const card = document.createElement('section');
    card.className = 'panel-card flow-timeline-card';

    const header = document.createElement('div');
    header.className = 'card-header';
    const titleWrap = document.createElement('div');
    titleWrap.className = 'stage-title-wrap';
    titleWrap.appendChild(makeIcon(ICONS.Activity, 14));
    const h3 = document.createElement('h3');
    h3.className = 'section-heading';
    h3.textContent = 'Visual Session Flow Timeline';
    titleWrap.appendChild(h3);
    header.appendChild(titleWrap);

    const actions = document.createElement('div');
    actions.className = 'flow-header-actions';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = `btn btn-sm ${snap.running ? 'btn-secondary' : 'btn-primary'}`;
    renderIconButtonContent(
      playBtn,
      snap.running ? ICONS.Pause : ICONS.Play,
      snap.running ? 'Pause' : 'Run Flow',
      12
    );
    playBtn.addEventListener('click', () => {
      if (snap.running) engine.stop();
      else engine.start();
      render();
    });

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn btn-ghost btn-sm';
    renderIconButtonContent(nextBtn, ICONS.ArrowRight, 'Next Step', 12);
    nextBtn.addEventListener('click', () => engine.nextStep(true));

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'btn btn-ghost btn-sm';
    skipBtn.textContent = 'Skip';
    skipBtn.addEventListener('click', () => engine.nextStep(false));

    actions.append(playBtn, nextBtn, skipBtn);
    header.appendChild(actions);
    card.appendChild(header);

    // Curated Flow selector + opt-in jitter/auto-step toggles
    const controlsBar = document.createElement('div');
    controlsBar.className = 'flow-controls-row';

    const flowChips = document.createElement('div');
    flowChips.className = 'filter-chips';
    for (const flow of pack.sessionFlows) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `filter-chip${loadedFlowId === flow.id ? ' active' : ''}`;
      btn.textContent = flow.name;
      btn.addEventListener('click', () => {
        loadedFlowId = flow.id;
        engine.loadFlow(flow.steps);
        render();
      });
      flowChips.appendChild(btn);
    }
    controlsBar.appendChild(flowChips);

    const toggles = document.createElement('div');
    toggles.className = 'flow-toggles';

    const jitterLbl = document.createElement('label');
    jitterLbl.className = 'checkbox-inline';
    const jitterChk = document.createElement('input');
    jitterChk.type = 'checkbox';
    jitterChk.checked = snap.jitterEnabled;
    jitterChk.addEventListener('change', () => {
      engine.setOptions({ jitterEnabled: jitterChk.checked });
      render();
    });
    jitterLbl.append(jitterChk, 'Human Jitter (±15–25%)');

    const stepLbl = document.createElement('label');
    stepLbl.className = 'checkbox-inline';
    const stepChk = document.createElement('input');
    stepChk.type = 'checkbox';
    stepChk.checked = snap.autoStepEnabled;
    stepChk.addEventListener('change', () => {
      engine.setOptions({ autoStepEnabled: stepChk.checked });
    });
    stepLbl.append(stepChk, 'Auto-Step Counters');

    toggles.append(jitterLbl, stepLbl);
    controlsBar.appendChild(toggles);
    card.appendChild(controlsBar);

    // Horizontal step chain with drag-to-reorder
    const chain = document.createElement('div');
    chain.className = 'flow-step-chain';
    enableAutoAnimate(chain, 160);

    snap.steps.forEach((step, idx) => {
      const act = pack.activities.find((a) => a.id === step.activityId);
      const item = document.createElement('div');
      item.className = `flow-step-card${idx === snap.currentIndex ? ' active' : ''}`;
      item.draggable = true;

      item.addEventListener('dragstart', () => {
        dragFromIndex = idx;
        item.classList.add('dragging');
      });
      item.addEventListener('dragend', () => {
        dragFromIndex = null;
        item.classList.remove('dragging');
      });
      item.addEventListener('dragover', (e) => e.preventDefault());
      item.addEventListener('drop', (e) => {
        e.preventDefault();
        if (dragFromIndex !== null && dragFromIndex !== idx) {
          engine.reorderStep(dragFromIndex, idx);
          dragFromIndex = null;
          render();
        }
      });

      const top = document.createElement('button');
      top.type = 'button';
      top.className = 'flow-step-select';
      const title = document.createElement('div');
      title.className = 'flow-step-title';
      title.textContent = `${idx + 1}. ${act?.label ?? step.activityId}`;
      top.appendChild(title);

      const slotsSummary = Object.values(step.slotOverrides).join(' · ');
      if (slotsSummary) {
        const sub = document.createElement('div');
        sub.className = 'flow-step-sub';
        sub.textContent = slotsSummary;
        top.appendChild(sub);
      }
      top.addEventListener('click', () => engine.jumpToStep(idx));
      item.appendChild(top);

      const rangeRow = document.createElement('div');
      rangeRow.className = 'flow-range-row';
      const minInput = document.createElement('input');
      minInput.type = 'number';
      minInput.min = '1';
      minInput.max = '240';
      minInput.className = 'mini-num';
      minInput.value = String(step.durationMinutesRange[0]);
      const sep = document.createElement('span');
      sep.className = 'muted-small';
      sep.textContent = '–';
      const maxInput = document.createElement('input');
      maxInput.type = 'number';
      maxInput.min = '1';
      maxInput.max = '240';
      maxInput.className = 'mini-num';
      maxInput.value = String(step.durationMinutesRange[1]);
      const unit = document.createElement('span');
      unit.className = 'muted-small';
      unit.textContent = 'm';

      const onRangeChange = () => {
        engine.updateStepRange(idx, [Number(minInput.value) || 5, Number(maxInput.value) || 15]);
        updateProgressUi();
      };
      minInput.addEventListener('change', onRangeChange);
      maxInput.addEventListener('change', onRangeChange);
      rangeRow.append(minInput, sep, maxInput, unit);
      item.appendChild(rangeRow);

      chain.appendChild(item);
    });
    card.appendChild(chain);

    // Live progress bar
    const progRow = document.createElement('div');
    progRow.className = 'flow-progress-row';
    const track = document.createElement('div');
    track.className = 'flow-progress-track';
    progressBarEl = document.createElement('div');
    progressBarEl.className = 'flow-progress-fill';
    track.appendChild(progressBarEl);
    progressTextEl = document.createElement('span');
    progressTextEl.className = 'mono-muted tabular';
    progRow.append(track, progressTextEl);
    card.appendChild(progRow);

    hostEl.appendChild(card);
    updateProgressUi();
  }

  function updateProgressUi(): void {
    if (!progressBarEl || !progressTextEl) return;
    const prog = engine.getProgress();
    const snap = engine.getSnapshot();
    progressBarEl.style.width = `${Math.round(prog.ratio * 100)}%`;
    progressTextEl.textContent = snap.running
      ? `${formatDurationMs(prog.elapsedMs)} / ${formatDurationMs(prog.totalMs)}`
      : `Step ${snap.currentIndex + 1}/${Math.max(1, snap.steps.length)} · ${Math.round(prog.totalMs / 60_000)}m scheduled`;
  }

  store.subscribe((topics) => {
    if (topics.has('selection') || topics.has('packs')) {
      render();
    }
  });

  setInterval(updateProgressUi, 1000);
  window.addEventListener('v3:next-flow-step', () => engine.nextStep(true));

  return {
    nextStep: () => engine.nextStep(true),
  };
}
