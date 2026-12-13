import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

/** The first path segment: '/recipes/42' -> 'recipes'. */
export const sectionOf = (pathname: string): string => pathname.split('/').filter(Boolean)[0] ?? '';

/**
 * Moving between sections fades the new page in over 250 ms (opacity only: a transform would move fixed children) (polish wave 2, M3; `.pp-page-in` in
 * motion.css). Keyed by section, not the full path, so opening a recipe inside Recipes never remounts the page.
 * No fill mode: a skipped animation shows the page in place; reduced motion skips it.
 */
export function RouteFade({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <div key={sectionOf(pathname)} className="pp-page-in">{children}</div>;
}

export default RouteFade;
