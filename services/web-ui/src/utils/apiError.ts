
/**
 * One way to put a failed request on screen (spec §3.3).
 *
 * - The API's `detail` when it sent one; otherwise the caller's fallback text.
 * - Axios transport text ("Network Error", "Request failed with status code 500") is never shown;
 *   our own thrown Errors pass through.
 *
 * Ported from pantrypal_premium 6d1214c (src/utils/apiError.ts). Core is English only, so callers
 * pass the fallback text itself instead of a translation key.
 */
export function withApiDetail(body: unknown, fallback: string): string {
  const raw = (body as { detail?: unknown } | null | undefined)?.detail;
  // A refusal may come as {code, message} (the shopping stores do): its message is the text to show.
  const msg = raw && typeof raw === 'object' ? (raw as { message?: unknown }).message : raw;
  const detail = typeof msg === 'string' && msg.trim() ? msg.trim() : null;
  return detail ?? fallback;
}

export function apiErrorMessage(err: unknown, fallback: string): string {
  const e = err as { isAxiosError?: boolean; response?: { data?: unknown }; message?: unknown } | null | undefined;
  if (e?.isAxiosError) return withApiDetail(e.response?.data, fallback);
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
