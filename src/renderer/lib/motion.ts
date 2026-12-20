import type { Transition } from 'motion/react';

export const SPRING_MICRO: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 34,
  mass: 0.7,
};
