import { useEffect, useRef, useState, type ReactNode } from 'react';
import { T } from './tokens';
import { useReducedMotion } from './provider';

/**
 * Numbers count up on arrival (palStack house rule, Harun 2026-11-21; from pantryPal's CountUp): T.moves.count
 * duration on an ease-out curve, from 0 on arrival and from the old value when it changes. Reduced motion shows the
 * final value from the first frame. Under a test runner the value is final at once too, so other tests never wait
 * for frames; a test of the count itself opts in with setCountInTests(true).
 */
let inTests = false;
export function setCountInTests(on: boolean): void { inTests = on; }
const isTestRun = (): boolean =>
  // No import.meta here: Jest under CRA (adminPal) runs CommonJS and cannot parse it. Vitest sets VITEST, Jest sets
  // JEST_WORKER_ID, so the two checks cover both runners.
  typeof process !== 'undefined' && (process.env?.VITEST || process.env?.JEST_WORKER_ID) !== undefined;

export const COUNT_MS: number = (T.moves.count as { duration?: number }).duration ?? 700;

export function useCount(target: number): number {
  const reduced = useReducedMotion();
  const animate = !reduced && typeof requestAnimationFrame === 'function' && (!isTestRun() || inTests);
  const [shown, setShown] = useState(() => (animate ? 0 : target));
  const from = useRef(animate ? 0 : target);
  useEffect(() => {
    if (!animate) { from.current = target; return undefined; }
    if (from.current === target) return undefined;
    const origin = from.current;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / COUNT_MS);
      const value = origin + (target - origin) * (1 - Math.pow(1 - p, 3));
      from.current = p < 1 ? value : target;
      setShown(p < 1 ? value : target);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, animate]);
  return animate ? shown : target;
}

/** A figure that counts up. The final text sits invisibly underneath, so the slot is as wide as the finished number
 *  and the row never shifts; the accessible name is the final value, never an in-between one. */
export function Count({ value, format = (n: number) => String(Math.round(n)), className, style }:
  { value: number; format?: (n: number) => ReactNode; className?: string; style?: React.CSSProperties }) {
  const reduced = useReducedMotion();
  const shown = useCount(value);
  const finalText = format(value);
  return (
    <span data-move="count" data-reduced={reduced ? 'true' : 'false'} aria-label={String(finalText)} role="text" className={className}
      style={{ display: 'inline-grid', fontVariantNumeric: 'tabular-nums', ...style }}>
      <span aria-hidden="true" style={{ gridArea: '1 / 1', visibility: 'hidden' }}>{finalText}</span>
      <span aria-hidden="true" style={{ gridArea: '1 / 1' }}>{format(shown)}</span>
    </span>
  );
}
