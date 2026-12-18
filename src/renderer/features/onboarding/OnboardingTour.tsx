import { useEffect, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Compass, SlidersHorizontal, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TOUR_STEPS } from '@/features/onboarding/tourSteps';
import { useShellStore } from '@/store/useShellStore';

interface BoxRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function OnboardingTour() {
  const isOpen = useShellStore((s) => s.isTourOpen);
  const stepIndex = useShellStore((s) => s.tourStepIndex);
  const activeWorkspace = useShellStore((s) => s.activeWorkspace);
  const isSidebarCollapsed = useShellStore((s) => s.isSidebarCollapsed);
  const isInspectorCollapsed = useShellStore((s) => s.isInspectorCollapsed);
  const setWorkspace = useShellStore((s) => s.setWorkspace);
  const setSettingsOpen = useShellStore((s) => s.setSettingsOpen);
  const setTourStepIndex = useShellStore((s) => s.setTourStepIndex);
  const closeTour = useShellStore((s) => s.closeTour);

  const [targetRect, setTargetRect] = useState<BoxRect | null>(null);
  const step = TOUR_STEPS[Math.max(0, Math.min(TOUR_STEPS.length - 1, stepIndex))];

  useEffect(() => {
    if (!isOpen || !step) return;
    if (activeWorkspace !== step.requiredWorkspace) {
      setWorkspace(step.requiredWorkspace);
    }
    if (step.ensurePanel === 'sidebar' && isSidebarCollapsed) {
      useShellStore.getState().requestToggleSidebar();
    }
    if (step.ensurePanel === 'preview' && isInspectorCollapsed) {
      useShellStore.getState().requestToggleInspector();
    }
  }, [activeWorkspace, isInspectorCollapsed, isOpen, isSidebarCollapsed, setWorkspace, step]);

  useEffect(() => {
    if (!isOpen || !step) return;

    const measure = () => {
      const el = document.querySelector(step.targetSelector);
      if (!el) {
        setTargetRect(null);
        return;
      }
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        setTargetRect(null);
        return;
      }
      setTargetRect({
        top: Math.max(4, r.top - 4),
        left: Math.max(4, r.left - 4),
        width: r.width + 8,
        height: r.height + 8,
      });
    };

    const t1 = window.setTimeout(measure, 60);
    const t2 = window.setTimeout(measure, 240);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [activeWorkspace, isOpen, step]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeTour();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (stepIndex < TOUR_STEPS.length - 1) setTourStepIndex(stepIndex + 1);
        else closeTour();
      } else if (e.key === 'ArrowLeft' && stepIndex > 0) {
        e.preventDefault();
        setTourStepIndex(stepIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeTour, isOpen, setTourStepIndex, stepIndex]);

  if (!isOpen || !step) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  const cardWidth = 420;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1180;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 760;

  let cardTop = Math.max(56, Math.round(vh / 2 - 190));
  let cardLeft = Math.max(16, Math.round(vw / 2 - cardWidth / 2));

  if (targetRect) {
    const spaceRight = vw - (targetRect.left + targetRect.width);
    const spaceLeft = targetRect.left;
    const spaceBelow = vh - (targetRect.top + targetRect.height);

    if (spaceBelow >= 340) {
      cardTop = Math.min(vh - 370, targetRect.top + targetRect.height + 12);
      cardLeft = Math.max(16, Math.min(vw - cardWidth - 16, targetRect.left));
    } else if (targetRect.top >= 360) {
      cardTop = Math.max(44, targetRect.top - 350);
      cardLeft = Math.max(16, Math.min(vw - cardWidth - 16, targetRect.left));
    } else if (spaceRight >= cardWidth + 24) {
      cardTop = Math.max(48, Math.min(vh - 370, targetRect.top));
      cardLeft = targetRect.left + targetRect.width + 12;
    } else if (spaceLeft >= cardWidth + 24) {
      cardTop = Math.max(48, Math.min(vh - 370, targetRect.top));
      cardLeft = targetRect.left - cardWidth - 12;
    }
  }

  return (
    <div
      data-slot="onboarding-tour-overlay"
      role="dialog"
      aria-label={step.title}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px]"
    >
      {targetRect ? (
        <div
          aria-hidden="true"
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
          }}
          className="pointer-events-none fixed rounded-lg ring-2 ring-primary shadow-[0_0_0_9999px_rgba(0,0,0,0.42)] transition-all duration-150"
        />
      ) : null}

      <div
        style={{ top: cardTop, left: cardLeft, width: cardWidth }}
        className="fixed z-50 flex max-w-[calc(100vw-32px)] flex-col gap-3 rounded-xl border border-border-specular bg-popover p-4 text-xs text-popover-foreground shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="size-4 text-primary" strokeWidth={1.75} />
            <Badge variant="outline" size="sm" className="font-mono text-[10px] tabular-nums">
              Step {stepIndex + 1} / {TOUR_STEPS.length}
            </Badge>
          </div>
          <Button size="icon-xs" variant="ghost" aria-label="Close Guided Tour" onClick={closeTour}>
            <X className="size-3.5" strokeWidth={1.75} />
          </Button>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-foreground">{step.title}</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{step.summary}</p>
        </div>

        <div className="min-w-0 rounded-lg border border-warning/35 bg-warning/10 p-2.5">
          <div className="text-[10px] font-semibold tracking-wide text-warning uppercase">
            Requirements Before This Step
          </div>
          <ul className="mt-1 space-y-1 text-[11px] text-foreground/90">
            {step.prerequisites.map((req) => (
              <li key={req} className="flex min-w-0 items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 size-3 shrink-0 text-warning" strokeWidth={1.75} />
                <span
                  className="min-w-0 flex-1"
                  style={{ overflowWrap: 'anywhere' }}
                >
                  {req}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="min-w-0 rounded-lg border border-border bg-card/60 p-2.5">
          <div className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
            How to Use It
          </div>
          <ol className="mt-1 list-decimal space-y-1 pl-4 text-[11px] text-foreground/90">
            {step.howToUse.map((line) => (
              <li key={line} className="break-words">{line}</li>
            ))}
          </ol>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5">
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              closeTour();
              setSettingsOpen(true);
            }}
          >
            <SlidersHorizontal className="size-3.5" strokeWidth={1.75} />
            <span>Settings &amp; Wizards</span>
          </Button>

          <div className="flex items-center gap-1.5">
            <Button
              size="xs"
              variant="outline"
              disabled={isFirst}
              onClick={() => setTourStepIndex(stepIndex - 1)}
            >
              <ChevronLeft className="size-3.5" strokeWidth={1.75} />
              <span>Back</span>
            </Button>
            <Button
              size="xs"
              variant="default"
              onClick={() => {
                if (isLast) closeTour();
                else setTourStepIndex(stepIndex + 1);
              }}
            >
              <span>{isLast ? 'Finish Tour' : 'Next'}</span>
              {!isLast ? <ChevronRight className="size-3.5" strokeWidth={1.75} /> : null}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
