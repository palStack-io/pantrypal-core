// Shared-element open: the card you tapped opens into the page you land on. The card's rectangle is remembered on
// click; the destination's hero reveals itself from that rectangle outwards (a growing clip with a slight depth push),
// so nothing is stretched. A plain reveal, no View Transitions API. Reduced motion: no reveal.
import { useLayoutEffect, type RefObject } from 'react';
import { T } from './tokens';
import { reducedNow } from './provider';

let origin: { key: string; rect: { top: number; left: number; right: number; bottom: number }; at: number } | null = null;

/** Call from a card's click handler, before navigating. */
export function rememberOrigin(el: Element | null | undefined, key: string | number): void {
  if (!el?.getBoundingClientRect) return;
  const r = el.getBoundingClientRect();
  origin = { key: String(key), rect: { top: r.top, left: r.left, right: r.right, bottom: r.bottom }, at: Date.now() };
}

/** In the destination hero: ``ref`` is the hero's root element. */
export function useSharedEntry(ref: RefObject<HTMLElement | null>, key: string | number): void {
  useLayoutEffect(() => {
    const el = ref.current;
    const o = origin;
    origin = null;
    if (!el || !o || o.key !== String(key) || Date.now() - o.at > 4000 || reducedNow() || !el.animate) return;
    const h = el.getBoundingClientRect();
    if (!h.width || !h.height) return;
    const px = (v: number) => `${Math.max(0, Math.round(v))}px`;
    const from = `inset(${px(o.rect.top - h.top)} ${px(h.right - o.rect.right)} ${px(h.bottom - o.rect.bottom)} ${px(o.rect.left - h.left)} round 20px)`;
    el.animate(
      [{ clipPath: from, transform: `perspective(${T.depth.perspective}px) translateZ(-40px)` }, { clipPath: 'inset(0px 0px 0px 0px round 0px)', transform: `perspective(${T.depth.perspective}px) translateZ(0)` }],
      { duration: T.duration.slow, easing: `cubic-bezier(${T.easing.enter.join(',')})` },
    );
  }, [ref, key]);
}
