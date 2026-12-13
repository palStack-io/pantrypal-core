import { useEffect } from 'react';

/**
 * Per-route document.title (WCAG 2.4.2): "<page> · pantryPal".
 *
 * Ported from pantrypal_premium 6d1214c: services/web-ui/src/i18n/useDocumentTitle.ts. Core is English only,
 * so it takes the title itself instead of a translation key.
 */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} · pantryPal`;
  }, [title]);
}
