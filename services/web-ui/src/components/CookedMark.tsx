import { useReducedMotion } from '../motion/useReducedMotion';

const DOTS = [0, 60, 120, 180, 240, 300].map((deg) => {
  const r = (deg * Math.PI) / 180;
  return { dx: Math.round(Math.cos(r) * 17), dy: Math.round(Math.sin(r) * 17) };
});

/**
 * "Cooked" mark: a ring and a tick. When `celebrate` is set (the moment someone marks a meal cooked)
 * the ring closes, the tick draws and six dots drift out once. At rest, and under Reduce motion, it is
 * simply the finished mark: the ring and tick carry their full stroke in their normal style, and the
 * dots are not rendered at all. The visible "Cooked" text lives next to it, so nothing depends on motion.
 */
export function CookedMark({ celebrate = false, size = 22 }: { celebrate?: boolean; size?: number }) {
  const reduced = useReducedMotion();
  const play = celebrate && !reduced;
  return (
    <span aria-hidden="true" style={{ position: 'relative', display: 'inline-flex', width: size, height: size, verticalAlign: 'middle' }}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ overflow: 'visible' }}>
        <circle cx="12" cy="12" r="10" className={play ? 'pp-cooked-ring' : undefined} style={{ ['--pp-ring-len' as string]: 63 }} />
        <path d="M7.5 12.5l3 3 6-6.5" className={play ? 'pp-cooked-tick' : undefined} style={{ ['--pp-tick-len' as string]: 20 }} />
      </svg>
      {play && DOTS.map((d, i) => (
        <span
          key={i}
          className="pp-cooked-dot"
          style={{ position: 'absolute', left: '50%', top: '50%', width: 4, height: 4, margin: -2, borderRadius: '50%', background: 'currentColor', ['--pp-dx' as string]: `${d.dx}px`, ['--pp-dy' as string]: `${d.dy}px` }}
        />
      ))}
    </span>
  );
}

export default CookedMark;
