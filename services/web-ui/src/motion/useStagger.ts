import { useEffect, useRef, type CSSProperties } from 'react';
import { useReducedMotion } from './useReducedMotion';

import { T, staggerDelay } from '../vendor/palstack-motion-kit';

/**
 * Cards rise in once when a page first shows them: the shared motion kit's Rise (lively, Harun 2026-11-30): from
 * slightly below and behind, on the enter curve, 60 ms apart, the sixth and later together, so a big pantry's last
 * card starts by 300 ms. Only on the page's first render: filtering, paging or an edit never replays it. Fill mode
 * backwards: once risen, no transform stays on the card. Reduced motion: none (the kit's CSS turns mk-rise into a fade).
 */
export const STAGGER_STEP_MS = T.stagger.step;
export const STAGGER_CAP = T.stagger.max - 1;

export function staggerStyle(index: number): CSSProperties {
  return { animation: 'mk-rise var(--mk-slow) var(--mk-ease-enter) backwards', transformOrigin: '50% 100%', animationDelay: `${Math.round(staggerDelay(index) * 1000)}ms` };
}

/** Returns (index) => style for the render where the list first has items (`ready`), then {} for good. Lists load
 *  after the page's first render, so "first render" would never see a card. */
export function useStagger(ready: boolean): (index: number) => CSSProperties {
  const reduced = useReducedMotion();
  const played = useRef(false);
  const playing = ready && !played.current;
  useEffect(() => { if (ready) played.current = true; }, [ready]);
  return (index: number) => (reduced || !playing ? {} : staggerStyle(index));
}
