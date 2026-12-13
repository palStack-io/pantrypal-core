/**
 * Motion tokens (JS side). The CSS side is `motion.css`; `motion.test.ts` fails if the two drift.
 * Durations in ms. Nothing here animates anything by itself: it only names the numbers.
 */
export const motion = {
  duration: { fast: 150, normal: 220, slow: 350, settle: 420, burst: 450, pop: 600 },
  /** Nothing may move on its own for longer than this (WCAG 2.2.2). */
  autoStopMs: 5000,
} as const;
