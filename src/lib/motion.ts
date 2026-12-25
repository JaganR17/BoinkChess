import type { Transition } from 'framer-motion';

/**
 * Crisp instrument motion tokens (beUI spring physics + Bencho tactile press)
 * with reduced-motion accessibility honored via MotionConfig.
 */

export const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const EASE_SHARP: [number, number, number, number] = [0.2, 0.9, 0.25, 1];

/** Razor-crisp shared layout spring for underline tabs & active row rail */
export const SPRING_LAYOUT: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 38,
  mass: 0.9,
};

/** Weighted spring for dialogs/sheets */
export const SPRING_PANEL: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 34,
  mass: 1,
};

/** Immediate tactile click feedback for buttons and badges */
export const SPRING_PRESS: Transition = {
  type: 'spring',
  stiffness: 580,
  damping: 32,
  mass: 0.75,
};

/** Smooth evaluation bar glide */
export const SPRING_EVAL: Transition = {
  type: 'spring',
  stiffness: 240,
  damping: 30,
  mass: 0.85,
};

export const TACTILE_TAP = { scale: 0.96 };

/** Instrument ticker animation for numerical evaluation changes */
export const TICKER_TRANSITION: Transition = {
  duration: 0.16,
  ease: EASE_OUT,
};
