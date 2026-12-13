import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, act } from '@testing-library/react';
import { PreferencesProvider, usePreferences, type PreferencesApi } from './PreferencesContext';

type OS = { reduceMotion?: boolean; transparency?: boolean; contrast?: boolean; forced?: boolean };
function setOS(os: OS) {
  const table: Record<string, boolean> = {
    '(prefers-reduced-motion: reduce)': !!os.reduceMotion,
    '(prefers-reduced-transparency: reduce)': !!os.transparency,
    '(prefers-contrast: more)': !!os.contrast,
    '(forced-colors: active)': !!os.forced,
  };
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: table[q] ?? false, media: q, onchange: null,
    addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

let api: PreferencesApi;
function Probe() { api = usePreferences(); return null; }
function mount() {
  render(<PreferencesProvider><Probe /></PreferencesProvider>);
}
const html = () => document.documentElement;

describe('PreferencesProvider', () => {
  beforeEach(() => {
    localStorage.clear();
    for (const a of ['data-motion', 'data-surface', 'data-contrast']) html().removeAttribute(a);
    setOS({});
  });

  it('follows the OS when there is no override', () => {
    setOS({ reduceMotion: true });
    mount();
    expect(api.prefs.reduceMotion).toBe(true);
    expect(html().getAttribute('data-motion')).toBe('reduced');
  });

  it('explicit override beats the OS; follow-device returns to it', () => {
    setOS({ reduceMotion: true });
    mount();
    act(() => api.setOverride('reduceMotion', false));
    expect(api.prefs.reduceMotion).toBe(false);
    expect(html().getAttribute('data-motion')).toBe('full');
    act(() => api.setOverride('reduceMotion', null));
    expect(api.prefs.reduceMotion).toBe(true);
    expect(html().getAttribute('data-motion')).toBe('reduced');
  });

  it('reduced transparency and contrast set their attributes', () => {
    setOS({ transparency: true, contrast: true });
    mount();
    expect(html().getAttribute('data-surface')).toBe('solid');
    expect(html().getAttribute('data-contrast')).toBe('high');
  });

  it('forced-colors counts as high contrast', () => {
    setOS({ forced: true });
    mount();
    expect(api.prefs.highContrast).toBe(true);
  });

  it('overrides persist in this browser', () => {
    mount();
    act(() => api.setOverride('reduceTransparency', true));
    expect(JSON.parse(localStorage.getItem('pp_a11y') || '{}')).toEqual({ reduceTransparency: true });
  });
});
