import { createContext, useContext, type ReactNode } from 'react';
import { useDarkMode } from '../hooks/useDarkMode';
import { usePreferencesOptional } from '../preferences/PreferencesContext';

interface ThemeContextValue {
  isDark: boolean;
  toggle: () => void;
  /** User/OS asked for more contrast -- pass to getColors(isDark, highContrast). */
  highContrast: boolean;
  /** User/OS asked for less transparency -- no backdrop blur, opaque scrims. */
  reduceTransparency: boolean;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { isDark, toggle } = useDarkMode();
  const prefs = usePreferencesOptional()?.prefs;
  const highContrast = prefs?.highContrast ?? false;
  const reduceTransparency = prefs?.reduceTransparency ?? false;
  return (
    <ThemeContext.Provider value={{ isDark, toggle, highContrast, reduceTransparency }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
