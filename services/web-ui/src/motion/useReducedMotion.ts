import { usePreferencesOptional } from '../preferences/PreferencesContext';

/**
 * True when the person has reduced motion: their explicit in-app choice if they made one, otherwise
 * the OS setting (the same resolved value that sets `data-motion` on the page root). For JavaScript
 * motion only; CSS animation is already covered by the global rule in App.css. Never read the OS
 * media query directly: an explicit "motion on" in Settings must win over it.
 */
export function useReducedMotion(): boolean {
  return usePreferencesOptional()?.prefs.reduceMotion ?? false;
}
