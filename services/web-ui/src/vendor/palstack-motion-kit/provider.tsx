import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { LazyMotion, MotionConfig } from 'motion/react';
import { applyCssTokens } from './tokens';

const QUERY = '(prefers-reduced-motion: reduce)';
const osPrefers = (): boolean => typeof window !== 'undefined' && !!window.matchMedia?.(QUERY)?.matches;

/** null = no provider above: the kit falls back to the browser setting. */
const ReducedContext = createContext<boolean | null>(null);

// Started at import so the chunk is usually in before the first move mounts.
const loadFeatures = () => import('./features').then((m) => m.default);
void loadFeatures().catch(() => undefined);

const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Mount once, inside the app's preferences provider, and hand it the app's own Reduce motion answer (the in-app
 * setting, else the device). The kit never reads an app file: this prop is the only way the app's choice gets in.
 * ``strict`` makes any heavy ``motion.*`` component throw, so every animated element is a small ``m.*``.
 * ``reducedMotion="always"`` drops transforms and keeps opacity changes, which is the kit's fade.
 * It also writes the --mk-* tokens and <html data-motion="reduced|full"> for motion.css and non-React code.
 */
export function MotionKitProvider({ reduced, children }: { reduced: boolean; children: ReactNode }) {
  useIsoLayoutEffect(() => {
    applyCssTokens();
    document.documentElement.setAttribute('data-motion', reduced ? 'reduced' : 'full');
  }, [reduced]);
  return (
    <ReducedContext.Provider value={reduced}>
      <LazyMotion features={loadFeatures} strict>
        <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>{children}</MotionConfig>
      </LazyMotion>
    </ReducedContext.Provider>
  );
}

/** Is motion reduced right now? The provider's answer, else the browser setting (pages outside the provider). */
export function useReducedMotion(): boolean {
  const fromApp = useContext(ReducedContext);
  const [os, setOs] = useState(osPrefers);
  useEffect(() => {
    if (fromApp !== null || typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia(QUERY);
    const on = () => setOs(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, [fromApp]);
  return fromApp ?? os;
}

/** For code outside React: the same answer, read from <html data-motion>, else the browser setting. */
export function reducedNow(): boolean {
  if (typeof document === 'undefined') return false;
  const d = document.documentElement.getAttribute('data-motion');
  if (d === 'reduced') return true;
  if (d === 'full') return false;
  return osPrefers();
}
