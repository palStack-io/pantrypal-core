import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck } from 'lucide-react';
import { getCheckin } from '../api';
import { getColors, spacing } from '../colors';
import { useTheme } from '../context/ThemeContext';

/** Local-storage key for "Not today" on a given day (local date). */
export const snoozeKey = (d: Date) => `pp-checkin-snooze:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const snoozedToday = () => { try { return localStorage.getItem(snoozeKey(new Date())) === '1'; } catch { return false; } };

/**
 * The way into the check-in from Inventory (research wave 1): "N things to check in on", only when there are some.
 * Polish wave 2 (W3, 2026-11-30): a slim one-line strip, not a card (on a phone the card pushed the first item halfway
 * down), and "Not today" hides it until tomorrow. It lands once (pp-land) and never nags.
 */
export function CheckinPrompt() {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [count, setCount] = useState(0);
  const [snoozed, setSnoozed] = useState(snoozedToday);
  useEffect(() => { getCheckin().then((r) => setCount(r.count)).catch(() => setCount(0)); }, []);
  if (!count || snoozed) return null;
  const notToday = () => { try { localStorage.setItem(snoozeKey(new Date()), '1'); } catch { /* private mode: hide for this visit */ } setSnoozed(true); };
  return (
    <div className="pp-land" role="status" style={{ display: 'flex', alignItems: 'center', gap: spacing.sm, minHeight: '52px', background: colors.warningBg, border: `1px solid ${colors.border}`, borderRadius: '14px', padding: `4px 4px 4px ${spacing.md}`, marginBottom: spacing.lg }}>
      <ClipboardCheck size={18} aria-hidden="true" style={{ color: colors.primaryDark, flex: 'none' }} />
      <span style={{ flex: '1 1 auto', minWidth: 0, fontWeight: 600, fontSize: '14px', color: colors.textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{(count === 1 ? `${count} thing to check in on` : `${count} things to check in on`)}</span>
      <button type="button" onClick={notToday} style={{ minHeight: '44px', padding: '0 10px', background: 'none', border: 0, borderRadius: '10px', color: colors.textSecondary, fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', flex: 'none' }}>
        Not today
      </button>
      <Link to="/check-in" style={{ minHeight: '44px', display: 'inline-flex', alignItems: 'center', padding: '0 16px', borderRadius: '10px', background: colors.primary, color: colors.onPrimary, fontWeight: 600, fontSize: '14px', textDecoration: 'none', flex: 'none' }}>
        Check in
      </Link>
    </div>
  );
}

export default CheckinPrompt;
