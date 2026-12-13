/**
 * Accessibility preferences: reduce motion, reduce transparency, high contrast.
 *
 * effective value = explicit in-app override ?? OS/browser setting.
 *
 * - Overrides live in this browser's localStorage `pp_a11y` (Core keeps no copy on the server).
 *   Only explicit choices are stored: "Follow device" removes the key.
 * - The effect is applied as attributes on <html>, which CSS keys on:
 *     data-motion="reduced" | "full" (explicit off beats the OS media query)
 *     data-surface="solid"   data-contrast="high"
 *
 * Ported from pantrypal_premium 6d1214c: services/web-ui/src/preferences/PreferencesContext.tsx,
 * without the language choice and the server copy (Core is English only).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { read, subscribe, type OsSignals } from './osSignals';

export type PrefKey = keyof OsSignals;
export type Overrides = Partial<Record<PrefKey, boolean>>;

export interface PreferencesApi {
  prefs: OsSignals;
  os: OsSignals;
  overrides: Overrides;
  setOverride: (key: PrefKey, value: boolean | null) => void;
}

const STORAGE_KEY = 'pp_a11y';
const KEYS: PrefKey[] = ['reduceMotion', 'reduceTransparency', 'highContrast'];

function loadLocal(): Overrides {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return Object.fromEntries(KEYS.filter((k) => typeof raw?.[k] === 'boolean').map((k) => [k, raw[k]]));
  } catch { return {}; }
}
function saveLocal(o: Overrides) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(o)); } catch { /* private mode */ }
}

const Ctx = createContext<PreferencesApi | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [os, setOs] = useState<OsSignals>(read);
  const [overrides, setOverrides] = useState<Overrides>(loadLocal);

  useEffect(() => subscribe(() => setOs(read())), []);

  const prefs = useMemo<OsSignals>(() => ({
    reduceMotion: overrides.reduceMotion ?? os.reduceMotion,
    reduceTransparency: overrides.reduceTransparency ?? os.reduceTransparency,
    highContrast: overrides.highContrast ?? os.highContrast,
  }), [overrides, os]);

  useEffect(() => {
    const el = document.documentElement;
    const set = (name: string, value: string | null) => (value ? el.setAttribute(name, value) : el.removeAttribute(name));
    set('data-motion', prefs.reduceMotion ? 'reduced' : overrides.reduceMotion === false ? 'full' : null);
    set('data-surface', prefs.reduceTransparency ? 'solid' : null);
    set('data-contrast', prefs.highContrast ? 'high' : null);
  }, [prefs, overrides.reduceMotion]);

  const setOverride = useCallback((key: PrefKey, value: boolean | null) => {
    setOverrides((prev) => {
      const next: Overrides = { ...prev };
      if (value === null) delete next[key]; else next[key] = value;
      saveLocal(next);
      return next;
    });
  }, []);

  const value = useMemo<PreferencesApi>(() => ({ prefs, os, overrides, setOverride }), [prefs, os, overrides, setOverride]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Non-throwing variant for ThemeContext, so components rendered without the provider (unit tests) still work. */
export function usePreferencesOptional(): PreferencesApi | null {
  return useContext(Ctx);
}

export function usePreferences(): PreferencesApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('usePreferences must be used inside PreferencesProvider');
  return ctx;
}
