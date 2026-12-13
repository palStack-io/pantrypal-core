/**
 * The user's OS/browser accessibility settings, read live from media queries.
 * Forced colours (Windows High Contrast) counts as "high contrast" -- the app
 * must not fight the system palette there either.
 */
export interface OsSignals {
  reduceMotion: boolean;
  reduceTransparency: boolean;
  highContrast: boolean;
}

const Q = {
  motion: '(prefers-reduced-motion: reduce)',
  transparency: '(prefers-reduced-transparency: reduce)',
  contrast: '(prefers-contrast: more)',
  forced: '(forced-colors: active)',
} as const;

const mq = (q: string) => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q) : null);
const matches = (q: string) => !!mq(q)?.matches;

export function read(): OsSignals {
  return {
    reduceMotion: matches(Q.motion),
    reduceTransparency: matches(Q.transparency),
    highContrast: matches(Q.contrast) || matches(Q.forced),
  };
}

/** Call `cb` whenever any of the four settings changes. Returns an unsubscribe. */
export function subscribe(cb: () => void): () => void {
  const lists = Object.values(Q).map(mq).filter((m): m is MediaQueryList => !!m);
  for (const m of lists) m.addEventListener?.('change', cb);
  return () => { for (const m of lists) m.removeEventListener?.('change', cb); };
}
