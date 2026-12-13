import { useEffect, useState, useRef } from 'react';
import { stepsForWidth } from './tourSteps';
import TourTooltip from './TourTooltip';

const PAD = 8;

interface Props {
  step: number;
  total: number;
  onNext: () => void;
  onPrev: () => void;
  onGoTo: (i: number) => void;
  onEnd: () => void;
}

export default function TourOverlay({ step, total, onNext, onPrev, onGoTo, onEnd }: Props) {
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const rafRef = useRef<number>(0);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setRect(null);
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
      cancelAnimationFrame(rafRef.current);
    };
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  // Escape ends it. There was no keyboard exit at all -- the only ways out
  // were the Skip button and clicking the dimmed backdrop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onEnd(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onEnd]);

  // Move focus into the panel so a keyboard or screen-reader user is actually
  // taken to the thing that just covered their screen. Measured before this:
  // document.activeElement stayed on <body>.
  useEffect(() => { panelRef.current?.focus(); }, [rect === null]);

  function measure() {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const steps = stepsForWidth(window.innerWidth);
      const s = steps[step];
      if (!s) { onEnd(); return; }
      // A centred step has no target: a zero-size "spot" in the middle keeps the
      // four dim panels covering the whole screen.
      if (s.centered) { setRect({ top: window.innerHeight / 2, left: window.innerWidth / 2, width: 0, height: 0 }); return; }
      const el = document.getElementById(s.zoneId);
      if (!el) { onNext(); return; }
      const r = el.getBoundingClientRect();
      // *** A TARGET THAT IS NOT ON SCREEN IS NOT A TARGET. ***
      // The off-canvas sidebar keeps its children in the DOM at left:-280px,
      // so getElementById found them and the spotlight landed outside the
      // viewport -- a dimmed screen highlighting nothing. Skip rather than
      // point at something invisible.
      const onScreen = r.width > 0 && r.height > 0
        && r.right > 0 && r.bottom > 0
        && r.left < window.innerWidth && r.top < window.innerHeight;
      if (!onScreen) { onNext(); return; }
      // Viewport coordinates, not document ones: every panel below is
      // `position: fixed`, so adding scrollY displaced the whole spotlight
      // once the page had been scrolled.
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    });
  }

  if (!rect) return null;

  const centered = !!stepsForWidth(window.innerWidth)[step]?.centered;
  const pad = centered ? 0 : PAD;
  const spotTop    = rect.top    - pad;
  const spotLeft   = rect.left   - pad;
  const spotWidth  = rect.width  + pad * 2;
  const spotHeight = rect.height + pad * 2;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label="Product tour"
      tabIndex={-1}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, pointerEvents: 'none', outline: 'none' }}
    >
      {/* 4-panel dim overlay — clicking any panel closes the tour */}
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, height: Math.max(0, spotTop), background: 'rgba(0,0,0,0.55)', pointerEvents: 'auto' }} onClick={onEnd} />
      <div style={{ position: 'fixed', top: spotTop + spotHeight, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.55)', pointerEvents: 'auto' }} onClick={onEnd} />
      <div style={{ position: 'fixed', top: spotTop, left: 0, width: Math.max(0, spotLeft), height: spotHeight, background: 'rgba(0,0,0,0.55)', pointerEvents: 'auto' }} onClick={onEnd} />
      <div style={{ position: 'fixed', top: spotTop, left: spotLeft + spotWidth, right: 0, height: spotHeight, background: 'rgba(0,0,0,0.55)', pointerEvents: 'auto' }} onClick={onEnd} />

      {/* Spotlight border ring */}
      {!centered && <div style={{
        position: 'fixed',
        top: spotTop, left: spotLeft,
        width: spotWidth, height: spotHeight,
        borderRadius: '14px',
        border: '2px solid rgba(255,255,255,0.22)',
        boxShadow: '0 0 0 1px rgba(217,119,6,0.4)',
        pointerEvents: 'none',
        transition: 'color 0.3s cubic-bezier(.4,0,.2,1), background-color 0.3s cubic-bezier(.4,0,.2,1), border-color 0.3s cubic-bezier(.4,0,.2,1), box-shadow 0.3s cubic-bezier(.4,0,.2,1), opacity 0.3s cubic-bezier(.4,0,.2,1), transform 0.3s cubic-bezier(.4,0,.2,1)',
      }} />}

      <TourTooltip
        step={step}
        total={total}
        spotRect={{ top: spotTop, left: spotLeft, width: spotWidth, height: spotHeight }}
        onNext={onNext}
        onPrev={onPrev}
        onGoTo={onGoTo}
        onEnd={onEnd}
      />
    </div>
  );
}
