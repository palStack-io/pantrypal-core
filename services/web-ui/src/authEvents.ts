// Lets the shared axios instance (api.ts) tell App.tsx that the session died —
// api.ts has no access to App.tsx's auth state, so it notifies through here
// instead of silently clearing tokens and leaving the app stuck on the
// authenticated UI with every request 401ing underneath.
type SessionExpiredHandler = () => void;

let handler: SessionExpiredHandler | null = null;

export function setSessionExpiredHandler(fn: SessionExpiredHandler | null) {
  handler = fn;
}

export function notifySessionExpired() {
  handler?.();
}
