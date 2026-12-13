import type { RendererStore } from '../state/store';
import type { ComposableActivityTemplate, GameActivityPack, SocialValuePillar } from '../types';
import { ICONS, makeIcon } from '../utils/icons';
import { animateStageEnter, enableAutoAnimate, MOTION } from '../utils/motion';
import { animate } from 'motion';

const CATEGORIES: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'endgame', label: 'Endgame' },
  { id: 'story', label: 'Story' },
  { id: 'farming', label: 'Farming' },
  { id: 'multiplayer', label: 'Multiplayer' },
  { id: 'social', label: 'Social' },
];

export function createPillarBadge(pillar: SocialValuePillar): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = `pillar-badge pillar-${pillar.toLowerCase()}`;
  span.textContent = pillar;
  return span;
}

function getSoloLockReason(pack: GameActivityPack, act: ComposableActivityTemplate, slots: Record<string, string>): string | null {
  const soloOpts = act.party?.soloRequiredOptions ?? [];
  if (soloOpts.length === 0) return null;
  for (const slot of Object.values(act.slots)) {
    const val = slots[slot.id] ?? slot.defaultValue;
    if (soloOpts.includes(val)) {
      return `${val} in ${pack.title} requires Solo play — party size locked to 1.`;
    }
  }
  return null;
}

export function mountActivityStageComposer(store: RendererStore): void {
  const hostEl = document.getElementById('v3-stage-composer-slot') as HTMLElement;
  if (!hostEl) return;

  async function applyComposedToDraft(
    pack: GameActivityPack,
    act: ComposableActivityTemplate,
    partyCurrent?: number
  ): Promise<void> {
    const res = await window.presenceApi.composePackActivity({
      gameId: pack.gameId,
      activityId: act.id,
      slotOverrides: store.packSlotOverrides,
      partyCurrent,
    });
    if (!res) return;

    store.packSlotOverrides = res.resolvedSlots;
    store.soloLockReason = res.soloLocked ? getSoloLockReason(pack, act, res.resolvedSlots) : null;
    store.activePillars = [...act.socialPillars];

    const party = res.payload.party?.size;
    store.updateDraft({
      presetId: act.id,
      activityType: res.payload.type,
      statusDisplayType: res.payload.status_display_type ?? act.statusDisplayType ?? 0,
      details: res.payload.details ?? '',
      state: res.payload.state ?? '',
      smallText: res.payload.assets?.small_text ?? store.draft.smallText,
      partyEnabled: Boolean(party),
      partyCur: party ? party[0] : 1,
      partyMax: party ? party[1] : store.draft.partyMax,
      timerMode: act.timestampPolicy === 'countdown' ? 'countdown' : store.draft.timerMode === 'none' ? 'elapsed' : store.draft.timerMode,
    });
    if (store.session?.status === 'active') {
      const snap = await window.presenceApi.setManualActivity(
        act.id,
        res.resolvedSlots,
        store.arbitrator?.manualLocked ?? false
      );
      store.setArbitrator(snap);
    }
    store.emit('composer');
  }

  function render(): void {
    const pack = store.getSelectedPack();
    hostEl.textContent = '';
    if (!pack || pack.activities.length === 0) {
      hostEl.classList.add('hidden');
      store.activePillars = [];
      return;
    }
    hostEl.classList.remove('hidden');

    const card = document.createElement('section');
    card.className = 'panel-card stage-composer-card';

    const header = document.createElement('div');
    header.className = 'card-header';
    const titleWrap = document.createElement('div');
    titleWrap.className = 'stage-title-wrap';
    titleWrap.appendChild(makeIcon(ICONS.Layers, 15));
    const h3 = document.createElement('h3');
    h3.className = 'section-heading';
    h3.textContent = 'Activity Stage Composer';
    titleWrap.appendChild(h3);

    const clusterPill = document.createElement('span');
    clusterPill.className = 'cluster-pill';
    clusterPill.textContent = pack.primaryCluster.replace('_', ' ');
    titleWrap.appendChild(clusterPill);
    header.appendChild(titleWrap);

    if (pack.antiCheat.warnings.length > 0) {
      const safeTag = document.createElement('span');
      safeTag.className = 'muted-small stage-anticheat-hint';
      safeTag.title = pack.antiCheat.warnings.join(' ');
      safeTag.textContent = pack.antiCheat.name !== 'None' ? `Safe vs ${pack.antiCheat.name}` : 'ToS-Safe Pack';
      header.appendChild(safeTag);
    }
    card.appendChild(header);

    // Category tabs
    const availableCats = new Set(pack.activities.map((a) => a.category));
    const tabBar = document.createElement('div');
    tabBar.className = 'stage-category-tabs';
    for (const cat of CATEGORIES) {
      if (cat.id !== 'all' && !availableCats.has(cat.id as ComposableActivityTemplate['category'])) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      const isActive = store.packCategoryTab === cat.id;
      btn.className = `stage-tab${isActive ? ' active' : ''}`;
      btn.textContent = cat.label;
      btn.addEventListener('click', () => {
        store.packCategoryTab = cat.id;
        render();
        const activeBtn = hostEl.querySelector('.stage-tab.active') as HTMLElement | null;
        if (activeBtn) {
          animate(activeBtn, { scale: [0.96, 1] }, { type: 'spring', stiffness: 420, damping: 32 });
        }
      });
      tabBar.appendChild(btn);
    }
    card.appendChild(tabBar);

    const visibleActivities = pack.activities.filter(
      (a) => store.packCategoryTab === 'all' || a.category === store.packCategoryTab
    );
    const activeActivity =
      visibleActivities.find((a) => a.id === store.selectedPackActivityId) ??
      visibleActivities[0] ??
      pack.activities[0];

    if (activeActivity && store.selectedPackActivityId !== activeActivity.id) {
      store.selectedPackActivityId = activeActivity.id;
      store.activePillars = [...activeActivity.socialPillars];
    }

    // Activity cards grid
    const actGrid = document.createElement('div');
    actGrid.className = 'stage-activity-grid';
    enableAutoAnimate(actGrid, 160);
    for (const act of visibleActivities) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const selected = activeActivity?.id === act.id;
      btn.className = `stage-activity-card${selected ? ' active' : ''}`;

      const lbl = document.createElement('div');
      lbl.className = 'stage-activity-label';
      lbl.textContent = act.label;
      btn.appendChild(lbl);

      const pillarsRow = document.createElement('div');
      pillarsRow.className = 'pillar-row';
      for (const p of act.socialPillars) {
        pillarsRow.appendChild(createPillarBadge(p));
      }
      btn.appendChild(pillarsRow);

      btn.addEventListener('click', () => {
        store.selectedPackActivityId = act.id;
        store.packSlotOverrides = {};
        void applyComposedToDraft(pack, act);
      });
      actGrid.appendChild(btn);
    }
    card.appendChild(actGrid);

    // Modifier pills + Party counter with Solo-Lock
    if (activeActivity) {
      const slotKeys = Object.values(activeActivity.slots);
      if (slotKeys.length > 0) {
        const modWrap = document.createElement('div');
        modWrap.className = 'stage-modifiers';
        for (const slot of slotKeys) {
          const group = document.createElement('div');
          group.className = 'modifier-group';

          const lbl = document.createElement('div');
          lbl.className = 'modifier-label';
          lbl.textContent = slot.label;
          group.appendChild(lbl);

          const pillsRow = document.createElement('div');
          pillsRow.className = 'modifier-pills';
          enableAutoAnimate(pillsRow, 150);

          const currentVal = store.packSlotOverrides[slot.id] ?? slot.defaultValue;
          for (const opt of slot.options) {
            const pill = document.createElement('button');
            pill.type = 'button';
            pill.className = `modifier-pill${currentVal === opt ? ' active' : ''}`;
            pill.textContent = opt;
            pill.addEventListener('click', () => {
              store.packSlotOverrides = { ...store.packSlotOverrides, [slot.id]: opt };
              void applyComposedToDraft(pack, activeActivity);
            });
            pillsRow.appendChild(pill);
          }

          if (slot.allowCustomInput) {
            const customInput = document.createElement('input');
            customInput.type = 'text';
            customInput.className = 'modifier-custom-input';
            customInput.maxLength = 48;
            customInput.placeholder = `Custom ${slot.label}...`;
            customInput.value = slot.options.includes(currentVal) ? '' : currentVal;
            customInput.addEventListener('change', () => {
              const v = customInput.value.trim();
              if (v) {
                store.packSlotOverrides = { ...store.packSlotOverrides, [slot.id]: v };
                void applyComposedToDraft(pack, activeActivity);
              }
            });
            pillsRow.appendChild(customInput);
          }

          group.appendChild(pillsRow);
          modWrap.appendChild(group);
        }
        card.appendChild(modWrap);
      }

      const lockReason = getSoloLockReason(pack, activeActivity, store.packSlotOverrides);
      store.soloLockReason = lockReason;
      if (activeActivity.party || lockReason) {
        const partyBar = document.createElement('div');
        partyBar.className = 'stage-party-bar';

        const left = document.createElement('div');
        left.className = 'stage-party-left';
        left.appendChild(makeIcon(lockReason ? ICONS.Lock : ICONS.Zap, 13));
        const txt = document.createElement('span');
        txt.className = lockReason ? 'solo-lock-text' : 'muted-small';
        txt.textContent = lockReason
          ? 'Solo-Locked (1/1)'
          : `Party Counter (${store.draft.partyCur}/${activeActivity.party?.max ?? store.draft.partyMax})`;
        if (lockReason) partyBar.title = lockReason;
        left.appendChild(txt);
        partyBar.appendChild(left);

        if (lockReason) {
          const tip = document.createElement('span');
          tip.className = 'solo-lock-tooltip';
          tip.textContent = lockReason;
          partyBar.appendChild(tip);
        } else if (activeActivity.party) {
          const controls = document.createElement('div');
          controls.className = 'party-stepper';
          const decBtn = document.createElement('button');
          decBtn.type = 'button';
          decBtn.className = 'btn btn-ghost btn-sm';
          decBtn.textContent = '-';
          decBtn.disabled = store.draft.partyCur <= 1;
          decBtn.addEventListener('click', () => {
            void applyComposedToDraft(pack, activeActivity, Math.max(1, store.draft.partyCur - 1));
          });
          const incBtn = document.createElement('button');
          incBtn.type = 'button';
          incBtn.className = 'btn btn-ghost btn-sm';
          incBtn.textContent = '+';
          incBtn.disabled = store.draft.partyCur >= (activeActivity.party?.max ?? 4);
          incBtn.addEventListener('click', () => {
            const max = activeActivity.party?.max ?? 4;
            void applyComposedToDraft(pack, activeActivity, Math.min(max, store.draft.partyCur + 1));
          });
          controls.append(decBtn, incBtn);
          partyBar.appendChild(controls);
        }
        card.appendChild(partyBar);
      }
    }

    hostEl.appendChild(card);
    if (MOTION.springSnappy) {
      animateStageEnter(card);
    }
  }

  store.subscribe((topics) => {
    if (topics.has('selection') || topics.has('packs') || topics.has('composer')) {
      render();
    }
  });
}
