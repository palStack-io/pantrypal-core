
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

/**
 * The AI service paused itself (its own spending ceiling or a monthly cap), answered as a 429 with an
 * `X-Error-Code`. That is NOT the pantry's own monthly quota, which also answers 429: callers that map a bare 429
 * to "you used your finds" must ask this first. Null for every other error.
 */
const PAUSED_KEYS: Record<string, string> = {
  ai_paused_today: "AI is paused for today and comes back tomorrow. Everything else still works.",
  ai_monthly_cap: "You have used this month's AI allowance for this feature. It starts again next month.",
};
export function aiPausedKey(err: unknown): string | null {
  const code = (err as { response?: { headers?: Record<string, unknown> } } | null | undefined)?.response?.headers?.['x-error-code'];
  return typeof code === 'string' && code in PAUSED_KEYS ? PAUSED_KEYS[code] : null;
}

export function apiErrorMessage(err: unknown, fallback: string): string {
  const e = err as { isAxiosError?: boolean; response?: { data?: unknown }; message?: unknown } | null | undefined;
  const paused = aiPausedKey(err);
  if (paused) return paused;
  if (e?.isAxiosError) return withApiDetail(e.response?.data, fallback);
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
