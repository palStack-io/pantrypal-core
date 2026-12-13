import { useCallback, useEffect, useRef, useState } from 'react';

export interface CookTimer {
  id: string;
  step: number;
  label: string;
  total: number;
  endsAt: number;
  done: boolean;
}

/** Three short soft tones. Best effort: a browser that blocks audio simply stays quiet; the chip still says done. */
function chime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [0, 0.35, 0.7].forEach(at => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.28);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + at);
      o.stop(ctx.currentTime + at + 0.3);
    });
    setTimeout(() => { ctx.close().catch(() => {}); }, 1500);
  } catch { /* no sound is fine */ }
  try { navigator.vibrate?.([200, 100, 200]); } catch { /* no vibration either */ }
}

/**
 * Timers that keep running while you move between steps. Time is kept as an end moment, not a countdown, so a
 * tab in the background never drifts. `now` ticks once a second while the cooking screen is open.
 */
export function useCookTimers() {
  const [timers, setTimers] = useState<CookTimer[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const rung = useRef(new Set<string>());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const finished = timers.filter(t => !t.done && t.endsAt <= now);
    if (!finished.length) return;
    if (finished.some(t => !rung.current.has(t.id))) chime();
    finished.forEach(t => rung.current.add(t.id));
    setTimers(ts => ts.map(t => (finished.some(f => f.id === t.id) ? { ...t, done: true } : t)));
  }, [now, timers]);

  const start = useCallback((step: number, index: number, label: string, seconds: number) => {
    const id = `${step}-${index}`;
    const at = Date.now();
    setNow(at);   // the clock reads from the start, not from the last tick (which showed a second too many)
    setTimers(ts => [...ts.filter(t => t.id !== id), { id, step, label, total: seconds, endsAt: at + seconds * 1000, done: false }]);
    rung.current.delete(id);
  }, []);

  const stop = useCallback((id: string) => setTimers(ts => ts.filter(t => t.id !== id)), []);

  const left = (t: CookTimer) => Math.max(0, (t.endsAt - now) / 1000);

  return { timers, now, start, stop, left };
}

/**
 * Keeps the screen on while cooking (Screen Wake Lock API). The browser drops the lock when the tab is hidden, so
 * it is asked for again on return. `held` is true only while a lock is actually held: we never claim it otherwise.
 */
export function useWakeLock() {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinel> } }).wakeLock;
    if (!wl) return;
    let sentinel: WakeLockSentinel | null = null;
    let alive = true;
    const ask = async () => {
      try {
        sentinel = await wl.request('screen');
        if (!alive) { sentinel.release().catch(() => {}); return; }
        setHeld(true);
        sentinel.addEventListener('release', () => { if (alive) setHeld(false); });
      } catch { setHeld(false); }
    };
    const onVisible = () => { if (document.visibilityState === 'visible') ask(); };
    ask();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      sentinel?.release().catch(() => {});
    };
  }, []);
  return held;
}
