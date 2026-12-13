/* The moves, as React components (from gatherPal's motion kit, 2026-11-30, made product-neutral). Each reads tokens.ts
   and switches to its reduced version (a short fade, an instant swap, or the final value) when useReducedMotion() is
   true. Every root carries data-move and data-reduced so tests and walkthroughs can tell which version rendered. */
import { forwardRef, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, m, useMotionValue, useSpring } from 'motion/react';
import { T, ease, sec, staggerDelay } from './tokens';
import { useReducedMotion } from './provider';
import { useQuietEntrance } from './entrance';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = Record<string, any>;
const P = T.depth.perspective;
const tag = (as: string): any => (m as Any)[as] || m.div;
const fade = { duration: sec(T.reduced.fade), ease: 'linear' as const };
const attrs = (move: string, reduced: boolean) => ({ 'data-move': move, 'data-reduced': reduced ? 'true' : 'false' });

type Base = { as?: string; style?: CSSProperties; className?: string; children?: ReactNode } & Any;

/** Rise: content enters from slightly below and behind. ``index`` staggers a list (``step``/``max`` override the
 *  tokens' 60 ms x 6). ``inView`` waits until it scrolls into view. Reduced: fade in, no stagger. */
export const Rise = forwardRef<HTMLElement, Base & { index?: number; inView?: boolean; step?: number; max?: number }>(function Rise(
  { as = 'div', index = 0, inView = false, step, max, style, children, ...rest }, ref) {
  const reduced = useReducedMotion();
  const quiet = useQuietEntrance();   // a quiet entrance takes the reduced fade (entrance.tsx)
  const still = reduced || quiet;
  const M = tag(as);
  const r = T.moves.rise;
  const from = still ? { opacity: 0 } : { opacity: 0, y: r.y, z: r.z, rotateX: r.tilt };
  const to = still ? { opacity: 1 } : { opacity: 1, y: 0, z: 0, rotateX: 0 };
  const transition = still ? fade : { duration: sec(r.duration), ease: ease(r.easing), delay: staggerDelay(index, step, max) };
  const run = inView ? { whileInView: to, viewport: { once: true, margin: '0px 0px -8% 0px' } } : { animate: to };
  return (
    <M ref={ref} {...attrs('rise', reduced)} initial={from} {...run} transition={transition}
      style={{ transformPerspective: P, ...style }} {...rest}>{children}</M>
  );
});

/** Lift: a tappable card tilts toward the pointer and lifts; pressing sinks it. Reduced: shadow only (motion.css).
 *  Touch never tilts while moving, so a finger can always scroll; it tilts toward the touch point on press. */
export const Lift = forwardRef<HTMLElement, Base & { tilt?: boolean }>(function Lift(
  { as = 'div', tilt = true, className = '', style, children, onPointerDown, onPointerMove, onPointerLeave, onPointerUp, onPointerCancel, ...rest }, ref) {
  const reduced = useReducedMotion();
  const M = tag(as);
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const sx = useSpring(rx, { stiffness: 260, damping: 26 });
  const sy = useSpring(ry, { stiffness: 260, damping: 26 });
  const maxTilt = T.depth.maxTilt;
  const aim = (e: any) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    const y = ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1;
    ry.set(Math.max(-1, Math.min(1, x)) * maxTilt);
    rx.set(-Math.max(-1, Math.min(1, y)) * maxTilt);
  };
  const settle = () => { rx.set(0); ry.set(0); };
  const motionProps = reduced ? {} : {
    whileHover: { y: T.depth.levels.lift.lift },
    whileTap: { scale: T.moves.lift.pressScale },
    transition: { duration: sec(T.moves.lift.duration), ease: ease(T.moves.lift.easing) },
  };
  return (
    <M ref={ref} {...attrs('lift', reduced)} className={`mk-lift ${className}`.trim()} {...motionProps}
      style={reduced ? style : { transformPerspective: P, rotateX: sx, rotateY: sy, ...style }}
      onPointerDown={(e: any) => { if (!reduced && tilt && e.pointerType === 'touch') aim(e); onPointerDown?.(e); }}
      onPointerMove={(e: any) => { if (!reduced && tilt && e.pointerType !== 'touch') aim(e); onPointerMove?.(e); }}
      onPointerLeave={(e: any) => { settle(); onPointerLeave?.(e); }}
      onPointerUp={(e: any) => { settle(); onPointerUp?.(e); }}
      onPointerCancel={(e: any) => { settle(); onPointerCancel?.(e); }} {...rest}>{children}</M>
  );
});

/** Sheet: a panel rises from behind the page. Reduced: fade in. */
export const Sheet = forwardRef<HTMLElement, Base>(function Sheet({ as = 'div', style, children, ...rest }, ref) {
  const reduced = useReducedMotion();
  const M = tag(as);
  const s = T.moves.sheet;
  return (
    <M ref={ref} {...attrs('sheet', reduced)}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: s.y, z: s.z, rotateX: s.tilt }}
      animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, z: 0, rotateX: 0 }}
      transition={reduced ? fade : { duration: sec(s.duration), ease: ease(s.easing) }}
      style={{ transformPerspective: P, transformOrigin: '50% 100%', ...style }} {...rest}>{children}</M>
  );
});

/** Flip: a card turns to its other side. Reduced: an instant swap (only the active face is rendered).
 *  Only the face showing takes clicks: a face turned away can still be hit otherwise. */
export function Flip({ flipped = false, front, back, className = '', style, ...rest }: { flipped?: boolean; front: ReactNode; back: ReactNode; className?: string; style?: CSSProperties } & Any) {
  const reduced = useReducedMotion();
  const f = T.moves.flip;
  if (reduced) {
    return <div {...attrs('flip', true)} data-flipped={flipped ? 'true' : 'false'} className={className} style={style} {...rest}>{flipped ? back : front}</div>;
  }
  const face: CSSProperties = { gridArea: '1 / 1', backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' };
  return (
    <div {...attrs('flip', false)} data-flipped={flipped ? 'true' : 'false'} className={className} style={{ perspective: P, ...style }} {...rest}>
      <m.div initial={false} animate={{ rotateY: flipped ? f.angle : 0 }} transition={{ duration: sec(f.duration), ease: ease(f.easing) }}
        style={{ display: 'grid', transformStyle: 'preserve-3d' }}>
        <div style={{ ...face, pointerEvents: flipped ? 'none' : 'auto' }} aria-hidden={flipped}>{front}</div>
        <div style={{ ...face, transform: `rotateY(${f.angle}deg)`, pointerEvents: flipped ? 'auto' : 'none' }} aria-hidden={!flipped}>{back}</div>
      </m.div>
    </div>
  );
}

/** Turn (the Flip, on one face): when ``value`` changes, the content turns in from the edge. One copy of the
 *  content, so focus and screen readers keep a single control. Reduced: an instant swap. */
export function Turn({ value, as = 'div', className = '', style, children, ...rest }: Base & { value: unknown }) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLElement | null>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const el = ref.current;
    if (reduced || !el || !el.animate) return;
    const f = T.moves.flip;
    el.animate(
      [{ transform: `perspective(${P}px) rotateY(${f.angle / 2}deg)`, opacity: 0.35 }, { transform: `perspective(${P}px) rotateY(0deg)`, opacity: 1 }],
      { duration: f.duration, easing: `cubic-bezier(${T.easing.spring.join(',')})` },
    );
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const Tag = as as any;
  return <Tag ref={ref} {...attrs('flip', reduced)} data-turned={value ? 'true' : 'false'} className={className} style={style} {...rest}>{children}</Tag>;
}

/** Pop: a small item springs into place, 80 ms after the one before. With ``replay`` (a heart, a tick) it stays still
 *  when it first appears and pops each time ``replay`` changes, so a page of saved hearts does not all pop on load.
 *  Reduced: appears with a quick fade. */
export const Pop = forwardRef<HTMLElement, Base & { index?: number; replay?: unknown }>(function Pop(
  { as = 'span', index = 0, replay, style, children, ...rest }, ref) {
  const reduced = useReducedMotion();
  const M = tag(as);
  const p = T.moves.pop;
  const firstReplay = useRef(replay);
  const still = replay !== undefined && Object.is(replay, firstReplay.current);
  return (
    <M key={replay === undefined ? undefined : String(replay)} ref={ref} {...attrs('pop', reduced)}
      initial={still ? false : reduced ? { opacity: 0 } : { scale: p.from, opacity: 0 }}
      animate={reduced ? { opacity: 1 } : { scale: 1, opacity: 1 }}
      transition={reduced ? fade : { duration: sec(p.duration), ease: ease(p.easing), delay: staggerDelay(index, p.step) }}
      style={{ display: as === 'span' ? 'inline-block' : undefined, ...style }} {...rest}>{children}</M>
  );
});

const clamp01 = (value: number) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));

/** Fill: a bar grows to its value (0..1). Reduced: shows the final value. */
export function Fill({ value = 0, inView = false, index = 0, className = '', trackClassName = '', style, fillStyle, label, ...rest }:
  { value?: number; inView?: boolean; index?: number; className?: string; trackClassName?: string; style?: CSSProperties; fillStyle?: CSSProperties; label?: string } & Any) {
  const reduced = useReducedMotion();
  const v = clamp01(value);
  const f = T.moves.fill;
  const run = inView ? { whileInView: { scaleX: 1 }, viewport: { once: true } } : { animate: { scaleX: 1 } };
  return (
    <div {...attrs('fill', reduced)} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-label={label}
      className={trackClassName} style={{ overflow: 'hidden', ...style }} {...rest}>
      {reduced
        ? <div className={className} style={{ width: `${v * 100}%`, height: '100%', ...fillStyle }} />
        : <m.div className={className} initial={{ scaleX: 0 }} {...run}
            transition={{ duration: sec(f.duration), ease: ease(f.easing), delay: staggerDelay(index, f.step) }}
            style={{ width: `${v * 100}%`, height: '100%', transformOrigin: 'left', ...fillStyle }} />}
    </div>
  );
}

/** A ring that fills to ``value`` (0..1); the same move, drawn round. Colours: props, else --mk-track / --mk-accent. */
export function FillRing({ value = 0, size = 64, stroke = 7, track = 'var(--mk-track, rgba(127,127,127,0.2))', color = 'var(--mk-accent, currentColor)', label }:
  { value?: number; size?: number; stroke?: number; track?: string; color?: string; label?: string }) {
  const reduced = useReducedMotion();
  const v = clamp01(value);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const f = T.moves.fill;
  return (
    <svg {...attrs('fill', reduced)} role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
      <m.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={c} initial={reduced ? false : { strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - v) }}
        transition={reduced ? { duration: 0 } : { duration: sec(f.duration), ease: ease(f.easing) }}
        style={{ rotate: -90, transformOrigin: 'center', transformBox: 'fill-box' }} />
    </svg>
  );
}

/** List motion: rows slide into their new place when something is added, removed or re-ordered; new rows rise in
 *  and leaving rows fade. Wrap the rows in <ListPresence>, give each <ListItem> a stable key. Reduced: rows just fade. */
export function ListPresence({ children }: { children: ReactNode }) {
  return <AnimatePresence initial mode="popLayout">{children}</AnimatePresence>;
}
export const ListItem = forwardRef<HTMLElement, Base & { index?: number; step?: number; max?: number }>(function ListItem(
  { as = 'div', index = 0, step, max, style, children, ...rest }, ref) {
  const reduced = useReducedMotion();
  const quiet = useQuietEntrance();
  const still = reduced || quiet;
  const M = tag(as);
  const r = T.moves.rise;
  return (
    <M ref={ref} {...attrs('list', reduced)}
      layout={reduced ? false : 'position'}
      initial={still ? { opacity: 0 } : { opacity: 0, y: r.y, z: r.z, rotateX: r.tilt }}
      animate={still ? { opacity: 1 } : { opacity: 1, y: 0, z: 0, rotateX: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
      transition={still ? fade : { duration: sec(r.duration), ease: ease(r.easing), delay: staggerDelay(index, step, max) }}
      style={{ transformPerspective: P, ...style }} {...rest}>{children}</M>
  );
});

/** Reveal: mounts its children when they scroll into view, so their own moves (Fill, Count, Pop) play when the
 *  person gets there. Reduced, or no IntersectionObserver: shown at once. */
export function Reveal({ minHeight = 0, children, ...rest }: { minHeight?: number; children: ReactNode } & Any) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);
  const [seen, setSeen] = useState(reduced || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (seen || !ref.current) return undefined;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { rootMargin: '0px 0px -10% 0px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen]);
  return <div ref={ref} {...attrs('reveal', reduced)} style={{ minHeight: seen ? undefined : minHeight }} {...rest}>{seen ? children : null}</div>;
}

/** Parallax: a cover image drifts a few pixels against the pointer and a little slower than the page on scroll.
 *  Touch only gets the scroll part. Reduced: it stays put. */
export function Parallax({ depth = 8, className, style, children, ...rest }: { depth?: number; className?: string; style?: CSSProperties; children?: ReactNode } & Any) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (reduced || !el) return undefined;
    let raf = 0, px = 0, py = 0, sy = 0;
    const apply = () => { raf = 0; el.style.transform = `translate3d(${(px * -depth).toFixed(1)}px, ${(py * -depth + sy * 0.12).toFixed(1)}px, 0)`; };
    const plan = () => { if (!raf) raf = requestAnimationFrame(apply); };
    const onMove = (e: PointerEvent) => { if (e.pointerType === 'touch') return; px = (e.clientX / window.innerWidth) * 2 - 1; py = (e.clientY / window.innerHeight) * 2 - 1; plan(); };
    const onScroll = () => { sy = Math.min(80, Math.max(0, window.scrollY)); plan(); };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('scroll', onScroll); if (raf) cancelAnimationFrame(raf); };
  }, [reduced, depth]);
  const pad = depth + 12; // bigger than its frame by the most it can move, so an edge never shows
  return <div ref={ref} {...attrs('parallax', reduced)} className={className} style={{ position: 'absolute', inset: -pad, willChange: reduced ? undefined : 'transform', ...style }} {...rest}>{children}</div>;
}

/** FillBar: the fill alone (0..1), for a track the caller draws itself (one that must not clip, or carries a mark).
 *  Grows to its value from the left; re-grows when the value changes. Reduced: drawn at its value. */
export function FillBar({ value = 0, index = 0, style }: { value?: number; index?: number; style?: CSSProperties }) {
  const reduced = useReducedMotion();
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const f = T.moves.fill;
  const base: CSSProperties = { width: `${v * 100}%`, height: '100%', ...style };
  if (reduced) return <div {...attrs('fill', true)} style={base} />;
  return <m.div {...attrs('fill', false)} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }}
    transition={{ duration: sec(f.duration), ease: ease(f.easing), delay: staggerDelay(index, f.step) }}
    style={{ ...base, transformOrigin: 'left' }} />;
}

/** StepIn: a step's content comes in from just below with a fade; the container around it stays still. Key it on
 *  the step so each step plays it once. Reduced: a fade only. */
export const StepIn = forwardRef<HTMLElement, Base>(function StepIn({ as = 'div', style, children, ...rest }, ref) {
  const reduced = useReducedMotion();
  const M = tag(as);
  const s = T.moves.step;
  return (
    <M ref={ref} {...attrs('step', reduced)}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: s.y }}
      animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
      transition={reduced ? fade : { duration: sec(s.duration), ease: ease(s.easing) }}
      style={style} {...rest}>{children}</M>
  );
});

/** Swap: content that changes in place (a slider's result) fades into its new value instead of snapping. Key it on
 *  the value. Opacity only, so it is the same under reduced motion. Never wrap a number that should count. */
export const Swap = forwardRef<HTMLElement, Base>(function Swap({ as = 'div', style, children, ...rest }, ref) {
  const reduced = useReducedMotion();
  const M = tag(as);
  return (
    <M ref={ref} {...attrs('swap', reduced)} initial={{ opacity: 0.35 }} animate={{ opacity: 1 }}
      transition={{ duration: sec(T.moves.swap.duration), ease: 'linear' }}
      style={style} {...rest}>{children}</M>
  );
});

/** Glide: one element moves between two resting places on the vertical axis (``to`` in px), slow on the enter
 *  curve. Reduced: it is simply there. */
export function Glide({ to = 0, style, children, ...rest }: { to?: number; style?: CSSProperties; children?: ReactNode } & Any) {
  const reduced = useReducedMotion();
  return (
    <m.div {...attrs('glide', reduced)} initial={false} animate={{ y: to }}
      transition={reduced ? { duration: 0 } : { duration: sec(T.duration.slow), ease: ease('enter') }}
      style={style} {...rest}>{children}</m.div>
  );
}

/** Shuffle: up to five cards fan out, swap and land with ``winner`` lifted forward; change ``playKey`` to replay.
 *  ``onDone`` fires when it lands (at once when reduced). Reduced: shows the winner only. */
export function Shuffle({ cards = [], winner = 0, playKey = 0, onDone, className = '', cardClassName = '', style }:
  { cards?: ReactNode[]; winner?: number; playKey?: unknown; onDone?: () => void; className?: string; cardClassName?: string; style?: CSSProperties }) {
  const reduced = useReducedMotion();
  const s = T.moves.shuffle;
  const list = cards.slice(0, 5);
  const win = Math.min(Math.max(winner, 0), Math.max(0, list.length - 1));
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    if (!list.length) return undefined;
    const id = setTimeout(() => doneRef.current?.(), reduced ? 0 : s.duration);
    return () => clearTimeout(id);
  }, [playKey, reduced, list.length, s.duration]);
  if (reduced) return <div {...attrs('shuffle', true)} data-winner={win} className={className} style={style}>{list[win]}</div>;
  const n = list.length;
  return (
    <div {...attrs('shuffle', false)} data-winner={win} className={className}
      style={{ position: 'relative', display: 'grid', perspective: P, transformStyle: 'preserve-3d', ...style }}>
      {list.map((card, i) => {
        const side = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;   // -1 .. 1 across the fan
        const isWinner = i === win;
        return (
          <m.div key={`${String(playKey)}-${i}`} className={cardClassName} style={{ gridArea: '1 / 1', zIndex: isWinner ? 2 : 1 }}
            initial={false}
            animate={isWinner
              ? { x: [0, side * 70, 30 * -side, 0], rotate: [0, side * 12, 6, 0], z: [0, 0, 40, 20], scale: [1, 1, 1.08, 1.04] }
              : { x: [0, side * 70, side * -40, 0], rotate: [0, side * 12, side * -8, 0], y: [0, -10, 0, 0], z: 0 }}
            transition={{ duration: sec(s.duration), ease: ease(s.easing), times: [0, 0.3, 0.6, 1] }}>
            {card}
          </m.div>
        );
      })}
    </div>
  );
}
