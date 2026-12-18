import type { Transition } from 'motion/react';

export const SPRING_MICRO: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 34,
  mass: 0.7,
};

export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.85,
};

export const SPRING_SHEET: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 30,
  mass: 0.9,
};

export const TWEEN_EXIT: Transition = {
  duration: 0.12,
  ease: [0.2, 0, 0, 1],
};
