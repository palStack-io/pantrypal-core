import { useState, useEffect } from 'react';
import { stepsForWidth } from './tourSteps';

const TOUR_KEY = 'pantrypal_tour_done';

async function fetchOnboardingStatus(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/me', { credentials: 'include' });   // Core: the session user carries onboarding_done
    if (!res.ok) return false;
    const data = await res.json();
    return data.onboarding_done === true || data.has_completed_onboarding === true;
  } catch {
    return false;
  }
}

async function markOnboardingDone(): Promise<void> {
  try {
    // Core keeps the flag as users.onboarding_done, set by POST /api/auth/onboarding-done.
    await fetch('/api/auth/onboarding-done', { method: 'POST', credentials: 'include' });
  } catch {
    // best-effort — localStorage is the fallback
  }
}

export function useTour(authenticated: boolean) {
  const [active, setActive] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!authenticated) return;

    // Fast path: localStorage says done — skip the API call entirely
    if (localStorage.getItem(TOUR_KEY)) return;

    let cancelled = false;
    fetchOnboardingStatus().then(done => {
      if (cancelled) return;
      if (done) {
        localStorage.setItem(TOUR_KEY, 'true');
      } else {
        const t = setTimeout(() => setActive(true), 800);
        return () => clearTimeout(t);
      }
    });
    return () => { cancelled = true; };
  }, [authenticated]);

  // The step COUNT is viewport-dependent now (a phone gets two steps, not
  // five), so it has to be read at click time rather than from the constant.
  function next() {
    if (step < stepsForWidth(window.innerWidth).length - 1) setStep(s => s + 1);
    else end();
  }

  function prev() {
    if (step > 0) setStep(s => s - 1);
  }

  function goTo(i: number) {
    setStep(i);
  }

  function end() {
    localStorage.setItem(TOUR_KEY, 'true');
    setActive(false);
    setStep(0);
    markOnboardingDone();
  }

  function replay() {
    localStorage.removeItem(TOUR_KEY);
    setStep(0);
    setActive(true);
  }

  return { active, step, total: stepsForWidth(typeof window === 'undefined' ? 1440 : window.innerWidth).length, next, prev, goTo, end, replay };
}
