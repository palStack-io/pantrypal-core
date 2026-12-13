import { useRef } from 'react';

/** Which way a number last moved ('up' | 'down'), or null before it has moved (polish wave 2, M5: quantity ticks). */
export function useChangeDirection(value: number): 'up' | 'down' | null {
  const prev = useRef(value);
  const dir = useRef<'up' | 'down' | null>(null);
  if (value !== prev.current) { dir.current = value > prev.current ? 'up' : 'down'; prev.current = value; }
  return dir.current;
}

/** True from the render where `flag` turns on until it turns off; false if it was already on at mount (M5: the
 *  favourite heart pulses when you mark it, not when the page opens on a favourite). */
export function useBecameTrue(flag: boolean): boolean {
  const seenOff = useRef(!flag);
  if (!flag) seenOff.current = true;
  return flag && seenOff.current;
}
