/**
 * Where a signed-out visitor was going, so signing in takes them there instead of to `/`.
 * Kept in sessionStorage (this tab only) and re-checked on the way out, since anything on this origin can write it.
 *
 * Ported from pantrypal_premium 6d1214c: services/web-ui/src (the intended-path half of the invitation helper; Core has
 * no invitations).
 */
const PENDING_PATH_KEY = 'pp_intended_path';
const NOT_WORTH_RETURNING_TO = ['/', '/verify-email', '/reset-password'];

export function rememberIntendedPath(pathWithQuery: string): void {
  if (!pathWithQuery.startsWith('/') || pathWithQuery.startsWith('//')) return;
  if (NOT_WORTH_RETURNING_TO.includes(pathWithQuery.split('?')[0])) return;
  try { sessionStorage.setItem(PENDING_PATH_KEY, pathWithQuery); } catch { /* incognito */ }
}

export function takeIntendedPath(): string | null {
  try {
    const v = sessionStorage.getItem(PENDING_PATH_KEY);
    sessionStorage.removeItem(PENDING_PATH_KEY);
    if (!v || !v.startsWith('/') || v.startsWith('//')) return null;
    return v;
  } catch { return null; }
}
