import autoAnimate from '@formkit/auto-animate';
import { animate, stagger } from 'motion';

export const MOTION = {
  springSnappy: { type: 'spring' as const, stiffness: 440, damping: 32 },
  springGentle: { type: 'spring' as const, stiffness: 300, damping: 28 },
  easeOutFast: [0.22, 1, 0.36, 1] as const,
};

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Crossfade + subtle upward settle when switching selected games */
export function animateStageEnter(el: HTMLElement): void {
  if (prefersReducedMotion()) return;
  animate(
    el,
    { opacity: [0, 1], y: [8, 0] },
    { duration: 0.2, ease: MOTION.easeOutFast }
  );
}

/** Staggered entrance for preset chips or catalog search results */
export function animateStaggerItems(target: string | Element[]): void {
  if (prefersReducedMotion()) return;
  if (Array.isArray(target) && target.length === 0) return;
  animate(
    target,
    { opacity: [0, 1], y: [6, 0] },
    { duration: 0.18, delay: stagger(0.025), ease: MOTION.easeOutFast }
  );
}

/** Command Palette (Ctrl+K) & Modal pop-in */
export function animateModalOpen(dialogEl: HTMLElement): void {
  if (prefersReducedMotion()) return;
  animate(
    dialogEl,
    { opacity: [0, 1], scale: [0.96, 1], y: [-6, 0] },
    MOTION.springSnappy
  );
}

export function enableAutoAnimate(container: HTMLElement | null, duration = 180): void {
  if (!container) return;
  autoAnimate(container, { duration });
}
