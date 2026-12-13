/**
 * A screen's full entrance once per browser session, then quietly (from finPal, 2026-11-20).
 *
 * The most-seen screen's full entrance (cards rising from a tilt, bars growing) is right the first time and noise every
 * time after. `useFirstVisitThisSession(key)` answers "is this the first mount of `key` in this tab's session?"
 * (sessionStorage, so a new tab or sign-in session gets it again), and `<QuietEntrance value>` tells the kit's
 * entrance moves under it (Rise, ListItem) to take the reduced fade instead: opacity only, no movement.
 *
 * The initial read is pure (React may call an initializer twice); the mark is written in an effect.
 */
import { createContext, useContext, useEffect, useState } from 'react';
import { T, sec } from './tokens';

export const QuietEntrance = createContext(false);

/** True inside `<QuietEntrance.Provider value>`: entrances fade instead of moving. */
export const useQuietEntrance = (): boolean => useContext(QuietEntrance);

/** The transition every quiet entrance uses: the kit's reduced fade. */
export const quietFade = { duration: sec(T.reduced.fade), ease: 'linear' as const };

const storageKey = (key: string) => `mk-entered:${key}`;

export function useFirstVisitThisSession(key: string): boolean {
  const [first] = useState(() => {
    try { return sessionStorage.getItem(storageKey(key)) === null; } catch { return true; }
  });
  useEffect(() => {
    try { sessionStorage.setItem(storageKey(key), '1'); } catch { /* private mode: every visit is a first */ }
  }, [key]);
  return first;
}
