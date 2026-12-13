/**
 * At most one unprompted nudge per session (docs/evidence + plan, "Cautions"). The first caller wins;
 * everyone after gets false until the tab is closed. Storage can be blocked, in which case we do not
 * nudge at all: failing quiet is the safe direction.
 */
const KEY = 'pp_nudge_used';

export function claimNudge(): boolean {
  try {
    if (sessionStorage.getItem(KEY)) return false;
    sessionStorage.setItem(KEY, '1');
    return true;
  } catch {
    return false;
  }
}
