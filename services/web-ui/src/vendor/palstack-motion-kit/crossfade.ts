import { flushSync } from 'react-dom';
import { reducedNow } from './provider';

/**
 * A view switch crossfades through the browser's view transition (motion.css sets the fast token); nothing moves.
 * Without view transitions, or with motion reduced (the app setting or the device), the switch simply happens.
 */
export function crossfade(update: () => void): void {
  const doc = typeof document !== 'undefined' ? (document as Document & { startViewTransition?: (cb: () => void) => unknown }) : null;
  if (!doc || typeof doc.startViewTransition !== 'function' || reducedNow()) { update(); return; }
  doc.startViewTransition(() => flushSync(update));
}
