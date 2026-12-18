import { create } from 'zustand';
import type { ComposableActivityTemplate, GameActivityPack } from '@shared/pack-schema';

export interface FlowStepItem {
  id: string;
  activityId: string;
  slotOverrides: Record<string, string>;
  baseMinutes: number;
  jitterEnabled: boolean;
  autoStep?: {
    slotId: string;
    delta: number;
  } | null;
}

export interface StudioSessionFlow {
  id: string;
  gameId: string;
  name: string;
  loop: boolean;
  humanJitter: boolean;
  steps: FlowStepItem[];
}

interface FlowStoreState {
  flowsByGame: Record<string, StudioSessionFlow>;
  runningFlowId: string | null;
  activeStepIndex: number;
  isPaused: boolean;
  stepStartedAtMs: number | null;
  nextTransitionAtMs: number | null;

  ensureFlowForPack: (pack: GameActivityPack) => StudioSessionFlow;
  updateFlow: (gameId: string, updater: (prev: StudioSessionFlow) => StudioSessionFlow) => void;
  startFlow: (pack: GameActivityPack) => void;
  togglePause: () => void;
  stopFlow: () => void;
  advanceStep: (pack: GameActivityPack) => void;
}

const STORAGE_KEY = 'presence-studio-flows-v1';

function loadPersistedFlows(): Record<string, StudioSessionFlow> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, StudioSessionFlow>;
  } catch {
    return {};
  }
}

function persistFlows(flows: Record<string, StudioSessionFlow>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(flows));
  } catch {
    // ignore storage quota errors
  }
}

function createInitialFlow(pack: GameActivityPack): StudioSessionFlow {
  const packFlow = pack.sessionFlows[0];
  if (packFlow) {
    return {
      id: `${pack.gameId}:${packFlow.id}`,
      gameId: pack.gameId,
      name: packFlow.name,
      loop: true,
      humanJitter: true,
      steps: packFlow.steps.map((s, idx) => ({
        id: `${packFlow.id}-step-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        activityId: s.activityId,
        slotOverrides: { ...s.slotOverrides },
        baseMinutes: Math.max(1, Math.round((s.durationMinutesRange[0] + s.durationMinutesRange[1]) / 2)),
        jitterEnabled: true,
        autoStep: null,
      })),
    };
  }
  const firstAct = pack.activities[0];
  return {
    id: `${pack.gameId}:default`,
    gameId: pack.gameId,
    name: `${pack.title} Session`,
    loop: true,
    humanJitter: true,
    steps: firstAct
      ? [
          {
            id: `step-${Date.now()}`,
            activityId: firstAct.id,
            slotOverrides: {},
            baseMinutes: 20,
            jitterEnabled: true,
            autoStep: null,
          },
        ]
      : [],
  };
}

export function computeJitteredDurationMs(baseMinutes: number, jitter: boolean): number {
  const baseMs = Math.max(1, baseMinutes) * 60_000;
  if (!jitter) return baseMs;
  const factor = 0.8 + Math.random() * 0.4; // ±20%
  return Math.round(baseMs * factor);
}

export const useFlowStore = create<FlowStoreState>((set, get) => ({
  flowsByGame: loadPersistedFlows(),
  runningFlowId: null,
  activeStepIndex: 0,
  isPaused: false,
  stepStartedAtMs: null,
  nextTransitionAtMs: null,

  ensureFlowForPack: (pack) => {
    const existing = get().flowsByGame[pack.gameId];
    if (existing) return existing;
    const created = createInitialFlow(pack);
    const next = { ...get().flowsByGame, [pack.gameId]: created };
    persistFlows(next);
    set({ flowsByGame: next });
    return created;
  },

  updateFlow: (gameId, updater) => {
    const current = get().flowsByGame[gameId];
    if (!current) return;
    const updated = updater(current);
    const next = { ...get().flowsByGame, [gameId]: updated };
    persistFlows(next);
    set({ flowsByGame: next });
  },

  startFlow: (pack) => {
    const flow = get().ensureFlowForPack(pack);
    const first = flow.steps[0];
    if (!first) return;
    const now = Date.now();
    const durMs = computeJitteredDurationMs(first.baseMinutes, flow.humanJitter && first.jitterEnabled);
    set({
      runningFlowId: flow.id,
      activeStepIndex: 0,
      isPaused: false,
      stepStartedAtMs: now,
      nextTransitionAtMs: now + durMs,
    });
    void window.presenceApi?.setManualActivity(first.activityId, first.slotOverrides, true);
  },

  togglePause: () => set((s) => ({ isPaused: !s.isPaused })),

  stopFlow: () =>
    set({
      runningFlowId: null,
      activeStepIndex: 0,
      isPaused: false,
      stepStartedAtMs: null,
      nextTransitionAtMs: null,
    }),

  advanceStep: (pack) => {
    const flow = get().flowsByGame[pack.gameId];
    if (!flow || flow.steps.length === 0) return;
    const nextIdx = get().activeStepIndex + 1;
    if (nextIdx >= flow.steps.length && !flow.loop) {
      get().stopFlow();
      return;
    }
    const wrappedIdx = nextIdx % flow.steps.length;
    const step = flow.steps[wrappedIdx];
    if (!step) return;

    // Apply autoStep slot counter if configured
    if (step.autoStep && step.autoStep.slotId) {
      const currentVal = step.slotOverrides[step.autoStep.slotId] ?? '1';
      const num = Number.parseInt(currentVal.replace(/\D+/g, ''), 10);
      if (Number.isFinite(num)) {
        const nextNum = num + step.autoStep.delta;
        const updatedStep: FlowStepItem = {
          ...step,
          slotOverrides: {
            ...step.slotOverrides,
            [step.autoStep.slotId]: String(nextNum),
          },
        };
        get().updateFlow(pack.gameId, (prev) => ({
          ...prev,
          steps: prev.steps.map((st, i) => (i === wrappedIdx ? updatedStep : st)),
        }));
      }
    }

    const now = Date.now();
    const durMs = computeJitteredDurationMs(step.baseMinutes, flow.humanJitter && step.jitterEnabled);
    set({
      activeStepIndex: wrappedIdx,
      stepStartedAtMs: now,
      nextTransitionAtMs: now + durMs,
    });
    void window.presenceApi?.setManualActivity(step.activityId, step.slotOverrides, true);
  },
}));

export function addStepFromComposer(
  pack: GameActivityPack,
  activity: ComposableActivityTemplate,
  slotOverrides: Record<string, string>
): void {
  const store = useFlowStore.getState();
  store.ensureFlowForPack(pack);
  store.updateFlow(pack.gameId, (prev) => ({
    ...prev,
    steps: [
      ...prev.steps,
      {
        id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        activityId: activity.id,
        slotOverrides: { ...slotOverrides },
        baseMinutes: 25,
        jitterEnabled: true,
        autoStep: null,
      },
    ],
  }));
}
