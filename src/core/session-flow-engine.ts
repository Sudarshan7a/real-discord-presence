import type { SessionFlowStep } from '../shared/pack-schema';

export interface JitterDurationOptions {
  jitterEnabled?: boolean;
  rng?: () => number;
}

export function calculateJitteredDurationMs(
  range: readonly [number, number],
  opts: JitterDurationOptions = {}
): number {
  const minMin = Math.max(0.1, Math.min(range[0], range[1]));
  const maxMin = Math.max(minMin, Math.max(range[0], range[1]));
  const minMs = Math.round(minMin * 60_000);
  const maxMs = Math.round(maxMin * 60_000);
  const rng = opts.rng ?? Math.random;

  const baseMin = minMin === maxMin ? minMin : minMin + (maxMin - minMin) * 0.5;
  let minutes = baseMin;

  if (opts.jitterEnabled) {
    const magnitude = 0.15 + Math.min(1, Math.max(0, rng())) * 0.1; // 15%..25%
    const sign = rng() < 0.5 ? -1 : 1;
    minutes = baseMin * (1 + sign * magnitude);
  }

  const rawMs = Math.round(minutes * 60_000);
  return Math.max(minMs, Math.min(maxMs, rawMs));
}

export interface AutoStepResult {
  next: string;
  incremented: boolean;
  completedCycle: boolean;
}

export function advanceAutoStepValue(rawValue: string, delta = 1): AutoStepResult {
  const val = rawValue.trim();
  if (!val || delta === 0) {
    return { next: rawValue, incremented: false, completedCycle: false };
  }

  // Case 1: "Run 1/3", "Wave 2/5", or "Boss 2 of 4"
  const fractionMatch = val.match(/^(.*?)(\d+)\s*(\/|of)\s*(\d+)(.*)$/i);
  if (fractionMatch) {
    const prefix = fractionMatch[1] ?? '';
    const cur = Number(fractionMatch[2]);
    const sep = fractionMatch[3] ?? '/';
    const max = Number(fractionMatch[4]);
    const suffix = fractionMatch[5] ?? '';
    if (Number.isFinite(cur) && Number.isFinite(max) && max > 0) {
      const target = cur + delta;
      if (target > max) {
        return {
          next: `${prefix}1${sep === 'of' ? ' of ' : sep}${max}${suffix}`,
          incremented: true,
          completedCycle: true,
        };
      }
      const nextCur = Math.max(1, target);
      const sepFormatted = sep.toLowerCase() === 'of' ? ' of ' : sep;
      return {
        next: `${prefix}${nextCur}${sepFormatted}${max}${suffix}`,
        incremented: true,
        completedCycle: nextCur === max,
      };
    }
  }

  // Case 2: "Floor 12-1 -> Floor 12-2" or "Act 1 -> Act 2"
  const trailingNum = val.match(/^(.*?[- ]?)(\d+)$/);
  if (trailingNum) {
    const prefix = trailingNum[1] ?? '';
    const num = Number(trailingNum[2]);
    if (Number.isFinite(num)) {
      const nextNum = Math.max(1, num + delta);
      return {
        next: `${prefix}${nextNum}`,
        incremented: true,
        completedCycle: false,
      };
    }
  }

  return { next: rawValue, incremented: false, completedCycle: false };
}

export function advanceStepSlotOverrides(
  slots: Record<string, string>,
  delta = 1
): { slots: Record<string, string>; changed: boolean } {
  const nextSlots: Record<string, string> = {};
  let changed = false;
  for (const [key, value] of Object.entries(slots)) {
    const stepped = advanceAutoStepValue(value, delta);
    nextSlots[key] = stepped.next;
    if (stepped.incremented) changed = true;
  }
  return { slots: nextSlots, changed };
}

export interface FlowStepSnapshot {
  steps: SessionFlowStep[];
  currentIndex: number;
  running: boolean;
  jitterEnabled: boolean;
  autoStepEnabled: boolean;
  stepStartedAtMs: number | null;
  stepDurationMs: number;
}

export class SessionFlowEngine {
  private steps: SessionFlowStep[] = [];
  private currentIndex = 0;
  private running = false;
  private jitterEnabled = false;
  private autoStepEnabled = true;
  private stepStartedAtMs: number | null = null;
  private stepDurationMs = 15 * 60_000;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly nowFn: () => number;
  private readonly rngFn: () => number;
  private onStepApply?: (step: SessionFlowStep, snapshot: FlowStepSnapshot) => void;

  constructor(opts?: {
    now?: () => number;
    rng?: () => number;
    onStepApply?: (step: SessionFlowStep, snapshot: FlowStepSnapshot) => void;
  }) {
    this.nowFn = opts?.now ?? (() => Date.now());
    this.rngFn = opts?.rng ?? Math.random;
    this.onStepApply = opts?.onStepApply;
  }

  public setOnStepApply(cb: (step: SessionFlowStep, snapshot: FlowStepSnapshot) => void): void {
    this.onStepApply = cb;
  }

  public loadFlow(steps: SessionFlowStep[]): FlowStepSnapshot {
    this.stop();
    this.steps = steps.map((s) => ({
      activityId: s.activityId,
      slotOverrides: { ...s.slotOverrides },
      durationMinutesRange: [s.durationMinutesRange[0], s.durationMinutesRange[1]],
    }));
    this.currentIndex = 0;
    this.recomputeDurationForCurrent();
    return this.getSnapshot();
  }

  public setOptions(opts: { jitterEnabled?: boolean; autoStepEnabled?: boolean }): FlowStepSnapshot {
    if (opts.jitterEnabled !== undefined) this.jitterEnabled = opts.jitterEnabled;
    if (opts.autoStepEnabled !== undefined) this.autoStepEnabled = opts.autoStepEnabled;
    return this.getSnapshot();
  }

  public reorderStep(fromIndex: number, toIndex: number): FlowStepSnapshot {
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= this.steps.length ||
      toIndex >= this.steps.length ||
      fromIndex === toIndex
    ) {
      return this.getSnapshot();
    }
    const [moved] = this.steps.splice(fromIndex, 1);
    if (!moved) return this.getSnapshot();
    this.steps.splice(toIndex, 0, moved);
    if (this.currentIndex === fromIndex) this.currentIndex = toIndex;
    return this.getSnapshot();
  }

  public updateStepRange(index: number, range: [number, number]): FlowStepSnapshot {
    const step = this.steps[index];
    if (!step) return this.getSnapshot();
    const min = Math.max(1, Math.round(Math.min(range[0], range[1])));
    const max = Math.max(min, Math.round(Math.max(range[0], range[1])));
    step.durationMinutesRange = [min, max];
    if (index === this.currentIndex) this.recomputeDurationForCurrent();
    return this.getSnapshot();
  }

  public start(): FlowStepSnapshot {
    if (this.steps.length === 0) return this.getSnapshot();
    this.running = true;
    this.scheduleCurrentStep();
    return this.getSnapshot();
  }

  public stop(): FlowStepSnapshot {
    this.running = false;
    this.stepStartedAtMs = null;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    return this.getSnapshot();
  }

  public nextStep(applyAutoStep = true): FlowStepSnapshot {
    if (this.steps.length === 0) return this.getSnapshot();
    const current = this.steps[this.currentIndex];
    if (applyAutoStep && this.autoStepEnabled && current) {
      const stepped = advanceStepSlotOverrides(current.slotOverrides, 1);
      if (stepped.changed && this.steps.length === 1) {
        current.slotOverrides = stepped.slots;
        if (this.running) this.scheduleCurrentStep();
        else this.onStepApply?.(current, this.getSnapshot());
        return this.getSnapshot();
      }
    }
    this.currentIndex = (this.currentIndex + 1) % this.steps.length;
    if (this.running) {
      this.scheduleCurrentStep();
    } else {
      this.recomputeDurationForCurrent();
      const step = this.steps[this.currentIndex];
      if (step) this.onStepApply?.(step, this.getSnapshot());
    }
    return this.getSnapshot();
  }

  public jumpToStep(index: number): FlowStepSnapshot {
    if (index < 0 || index >= this.steps.length) return this.getSnapshot();
    this.currentIndex = index;
    if (this.running) {
      this.scheduleCurrentStep();
    } else {
      this.recomputeDurationForCurrent();
      const step = this.steps[this.currentIndex];
      if (step) this.onStepApply?.(step, this.getSnapshot());
    }
    return this.getSnapshot();
  }

  public getProgress(): { elapsedMs: number; totalMs: number; ratio: number } {
    if (!this.running || this.stepStartedAtMs === null) {
      return { elapsedMs: 0, totalMs: this.stepDurationMs, ratio: 0 };
    }
    const elapsedMs = Math.max(0, this.nowFn() - this.stepStartedAtMs);
    const totalMs = Math.max(1000, this.stepDurationMs);
    return { elapsedMs, totalMs, ratio: Math.min(1, elapsedMs / totalMs) };
  }

  public getSnapshot(): FlowStepSnapshot {
    return {
      steps: this.steps.map((s) => ({
        activityId: s.activityId,
        slotOverrides: { ...s.slotOverrides },
        durationMinutesRange: [s.durationMinutesRange[0], s.durationMinutesRange[1]],
      })),
      currentIndex: this.currentIndex,
      running: this.running,
      jitterEnabled: this.jitterEnabled,
      autoStepEnabled: this.autoStepEnabled,
      stepStartedAtMs: this.stepStartedAtMs,
      stepDurationMs: this.stepDurationMs,
    };
  }

  private recomputeDurationForCurrent(): void {
    const step = this.steps[this.currentIndex];
    if (!step) return;
    this.stepDurationMs = calculateJitteredDurationMs(step.durationMinutesRange, {
      jitterEnabled: this.jitterEnabled,
      rng: this.rngFn,
    });
  }

  private scheduleCurrentStep(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const step = this.steps[this.currentIndex];
    if (!step) return;
    this.recomputeDurationForCurrent();
    this.stepStartedAtMs = this.nowFn();
    this.onStepApply?.(step, this.getSnapshot());
    this.timer = setTimeout(() => {
      this.timer = null;
      this.nextStep(true);
    }, this.stepDurationMs);
  }
}
