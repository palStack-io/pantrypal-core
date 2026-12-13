// The kit's values. tokens/motion-tokens.json is the single source of truth for every pal; nothing in a piece
// hard-codes a duration, easing or distance. Started from gatherPal's motion-tokens.json (2026-11-30, byte-identical).
import tokens from './tokens/motion-tokens.json';

export const T = tokens;
export type EasingName = 'standard' | 'enter' | 'spring' | 'send';

/** ms -> seconds, the unit Motion wants. */
export const sec = (ms: number): number => ms / 1000;

/** Cubic-bezier array for a named easing. */
export const ease = (name: string): [number, number, number, number] =>
  (T.easing as unknown as Record<string, [number, number, number, number]>)[name];

const bezier = (a: number[]) => `cubic-bezier(${a.join(',')})`;

/** Delay (seconds) for the ``index``th item in a list; items past ``max`` share the last delay. */
export function staggerDelay(index: number, step: number = T.stagger.step, max: number = T.stagger.max): number {
  return sec(Math.min(Math.max(index, 0), max - 1) * step);
}

type Shadow = { y: number; blur: number; spread: number; alpha: number };
const shadowCss = (s: Shadow) => `0 ${s.y}px ${s.blur}px ${s.spread}px rgba(var(--mk-shadow-rgb), ${s.alpha})`; // i18n-ignore: a CSS value, not copy

/** Every token as a CSS custom property, for motion.css and hand-written transitions. */
export function cssVars(): Record<string, string> {
  const v: Record<string, string> = {
    '--mk-fast': `${T.duration.fast}ms`,
    '--mk-base': `${T.duration.base}ms`,
    '--mk-slow': `${T.duration.slow}ms`,
    '--mk-celebrate': `${T.duration.celebrate}ms`,
    '--mk-ease': bezier(T.easing.standard),
    '--mk-ease-enter': bezier(T.easing.enter),
    '--mk-ease-spring': bezier(T.easing.spring),
    '--mk-ease-send': bezier(T.easing.send),
    '--mk-persp': `${T.depth.perspective}px`,
    '--mk-tilt': `${T.depth.maxTilt}deg`,
    '--mk-stagger': `${T.stagger.step}ms`,
    '--mk-press': String(T.moves.lift.pressScale),
    '--mk-reduced': `${T.reduced.fade}ms`,
    '--mk-rise-y': `${T.moves.rise.y}px`, '--mk-rise-z': `${T.moves.rise.z}px`, '--mk-rise-tilt': `${T.moves.rise.tilt}deg`,
    '--mk-sheet-y': `${T.moves.sheet.y}px`, '--mk-sheet-z': `${T.moves.sheet.z}px`, '--mk-sheet-tilt': `${T.moves.sheet.tilt}deg`,
    '--mk-pop-dur': `${T.moves.pop.duration}ms`,
    '--mk-fill-dur': `${T.moves.fill.duration}ms`,
    '--mk-flip-dur': `${T.moves.flip.duration}ms`,
    '--mk-spin': `${T.moves.spin.duration}ms`,
    '--mk-image-fade': `${T.image.fade}ms`,
  };
  for (const [name, s] of Object.entries(T.depth.shadow)) v[`--mk-shadow-${name}`] = shadowCss(s as Shadow);
  for (const [name, lvl] of Object.entries(T.depth.levels)) {
    v[`--mk-depth-${name}-y`] = `${lvl.lift}px`;
    v[`--mk-depth-${name}-scale`] = String(lvl.scale);
  }
  return v;
}

/** Write the tokens onto <html>. The provider calls it once; call it yourself before first paint if you like. */
export function applyCssTokens(el: HTMLElement | null = typeof document !== 'undefined' ? document.documentElement : null): void {
  if (!el) return;
  for (const [k, val] of Object.entries(cssVars())) el.style.setProperty(k, val);
}
