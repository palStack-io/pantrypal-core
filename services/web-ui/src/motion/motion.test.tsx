/// <reference types="node" />
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { PreferencesProvider, usePreferences, type PreferencesApi } from '../preferences/PreferencesContext';
import { useReducedMotion } from './useReducedMotion';
import { claimNudge } from './nudge';
import { motion } from './motion';
import CookedMark from '../components/CookedMark';
import EmptyState from '../components/EmptyState';
import { ThemeProvider } from '../context/ThemeContext';

const here = resolve(process.cwd(), 'src');
const rawCss = readFileSync(resolve(here, 'motion/motion.css'), 'utf8');
const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');
const appCss = readFileSync(resolve(here, 'App.css'), 'utf8');
const sources: Record<string, string> = Object.fromEntries(
  (readdirSync(here, { recursive: true }) as string[])
    .filter((p) => /\.(tsx?|css)$/.test(p))
    .map((p) => [p, readFileSync(resolve(here, p), 'utf8')]),
);

function setOS(reduce: boolean) {
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: q === '(prefers-reduced-motion: reduce)' ? reduce : false, media: q, onchange: null,
    addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

let api: PreferencesApi;
function Probe() { api = usePreferences(); return <span data-testid="r">{String(useReducedMotion())}</span>; }
const withPrefs = (ui: React.ReactNode) => <ThemeProvider><PreferencesProvider>{ui}</PreferencesProvider></ThemeProvider>;

describe('motion tokens', () => {
  it('CSS variables match motion.ts', () => {
    for (const [name, ms] of Object.entries(motion.duration)) {
      expect(css, name).toContain(`--pp-dur-${name}: ${ms}ms;`);
    }
  });
});

describe('Reduce motion contract (static)', () => {
  it('both reduce blocks in App.css reset delays as well as durations', () => {
    const blocks = appCss.match(/animation-duration: 0\.01ms !important;[^}]*}/g) ?? [];
    expect(blocks).toHaveLength(2);
    for (const b of blocks) {
      expect(b).toContain('animation-delay: 0s !important');
      expect(b).toContain('transition-delay: 0s !important');
      expect(b).toContain('animation-iteration-count: 1 !important');
    }
  });

  it('no source file uses animation-fill-mode forwards or both (a skipped animation must show the resting style)', () => {
    const bad = Object.entries(sources)
      .filter(([p]) => !/\.test\./.test(p))
      .filter(([, raw]) => {
        const text = raw.replace(/\/\*[\s\S]*?\*\//g, '');
        return /animation-fill-mode|animationFillMode/.test(text) || /animation:[^;`'"]*\b(forwards|both)\b/.test(text);
      })
      .map(([p]) => p);
    expect(bad).toEqual([]);
  });

  it('nothing in motion.css loops forever; the idle loop stops by 5 s', () => {
    expect(css).not.toMatch(/infinite/);
    const passes = Number(/pp-idle-jar \{[^}]*2500ms[^}]*\s(\d+);/.exec(css)?.[1]);
    expect(passes * 2500).toBeLessThanOrEqual(motion.autoStopMs);
  });

  it('every moment class rests in its end state (no hidden or intermediate base style)', () => {
    // The dots are the only moment element that rests invisible, by design, and they are not rendered under reduce.
    expect(css).toMatch(/\.pp-cooked-dot \{ opacity: 0;/);
    expect(css).toMatch(/\.pp-cooked-ring \{[^}]*stroke-dashoffset: 0;/);
    expect(css).toMatch(/\.pp-cooked-tick \{[^}]*stroke-dashoffset: 0;/);
  });
});

describe('useReducedMotion', () => {
  beforeEach(() => { localStorage.clear(); setOS(false); });

  it('follows the OS, and an explicit in-app choice wins in both directions', () => {
    setOS(true);
    render(withPrefs(<Probe />));
    expect(screen.getByTestId('r').textContent).toBe('true');
    act(() => api.setOverride('reduceMotion', false));
    expect(screen.getByTestId('r').textContent).toBe('false');
    act(() => api.setOverride('reduceMotion', null));
    expect(screen.getByTestId('r').textContent).toBe('true');
  });

  it('turning Reduce motion on in-app flips it live with no reload', () => {
    render(withPrefs(<Probe />));
    expect(screen.getByTestId('r').textContent).toBe('false');
    act(() => api.setOverride('reduceMotion', true));
    expect(screen.getByTestId('r').textContent).toBe('true');
  });
});

describe('CookedMark', () => {
  beforeEach(() => { localStorage.clear(); setOS(false); });

  it('at rest it is the finished mark: no animation classes, no dots', () => {
    const { container } = render(withPrefs(<CookedMark />));
    expect(container.querySelector('.pp-cooked-ring')).toBeNull();
    expect(container.querySelectorAll('.pp-cooked-dot')).toHaveLength(0);
    expect(container.querySelector('svg path')).not.toBeNull(); // the tick is still there
  });

  it('celebrating plays the ring, tick and six dots', () => {
    const { container } = render(withPrefs(<CookedMark celebrate />));
    expect(container.querySelector('.pp-cooked-ring')).not.toBeNull();
    expect(container.querySelector('.pp-cooked-tick')).not.toBeNull();
    expect(container.querySelectorAll('.pp-cooked-dot')).toHaveLength(6);
  });

  it('under Reduce motion it still shows the tick, and renders no particles or animation classes', () => {
    setOS(true);
    const { container } = render(withPrefs(<CookedMark celebrate />));
    expect(container.querySelectorAll('.pp-cooked-dot')).toHaveLength(0);
    expect(container.querySelector('.pp-cooked-ring')).toBeNull();
    expect(container.querySelector('svg path')).not.toBeNull();
  });
});

describe('nudge', () => {
  it('only the first caller in a session gets it', () => {
    sessionStorage.clear();
    expect(claimNudge()).toBe(true);
    expect(claimNudge()).toBe(false);
  });
  it('fails quiet when storage is blocked', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(claimNudge()).toBe(false);
    spy.mockRestore();
  });
});

describe('EmptyState idle jar', () => {
  it('the default jar sways and steams, and has no infinite loop', () => {
    const { container } = render(withPrefs(<EmptyState title="Nothing yet" />));
    expect(container.querySelector('.pp-idle-jar')).not.toBeNull();
    expect(container.querySelector('.pp-idle-steam')).not.toBeNull();
  });
});
