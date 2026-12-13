import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useCountUp } from '../motion/countUp';
import { getCheckinWeek, type CheckinWeek } from '../api';
import { getColors, spacing } from '../colors';
import { useTheme } from '../context/ThemeContext';
import { useToast } from './Toast';

/**
 * "This week": what the pantry used in time (research wave 2, PANTRYPAL_ROADMAP 5e). Wins first; "lost to waste" second,
 * smaller and on by default (2026-10-22). Counts only: there are no prices yet, so no money figure appears.
 * It shows only when the week has something in it, resets every Monday (UTC, the server's week), and "Hide this"
 * turns it off in this browser (Core keeps no per-person setting for it).
 *
 * Motion: the card lands (pp-land) and the ring draws to its share once (pp-week-ring); under Reduce motion both
 * show their still end state (motion.css contract).
 */
/** "Hide this" is remembered in this browser. */
export const HIDE_KEY = 'pp_weekly_summary_hidden';

export function WeeklySummary() {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const toast = useToast();
  const [week, setWeek] = useState<CheckinWeek | null>(null);

  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(HIDE_KEY) === 'true'; } catch { return false; } });
  useEffect(() => { if (!hidden) getCheckinWeek().then(setWeek).catch(() => setWeek(null)); }, [hidden]);
  // The ring's number counts up with the ring's sweep (house rule: numbers count up on arrival).
  const usedShown = useCountUp(week?.used ?? 0);
  if (hidden || !week || !week.enabled || week.base === 0) return null;

  const hide = () => {
    try { localStorage.setItem(HIDE_KEY, 'true'); } catch { /* private mode: hidden for this visit */ }
    setHidden(true);
    setWeek(null);
    toast.success("Hidden in this browser. Settings, Notifications shows it again.");
  };

  const share = week.base > 0 ? Math.min(1, week.used / week.base) : 0;
  const ringLen = 2 * Math.PI * 30;
  const tile = (n: number, label: string, win: boolean) => (
    <div style={{ flex: '1 1 120px', background: win ? colors.accentBg : colors.card, border: `1px solid ${colors.border}`, borderRadius: '16px', padding: `${spacing.sm} ${spacing.md}`, display: 'flex', flexDirection: 'column', gap: '2px' }}>
      <span style={{ fontSize: win ? '22px' : '18px', fontWeight: 700, color: win ? colors.textPrimary : colors.textSecondary }}>{n}</span>
      <span style={{ fontSize: '13px', color: colors.textSecondary }}>{label}</span>
    </div>
  );

  return (
    <section aria-label={(week.used === 1 ? `${week.used} thing used in time` : `${week.used} things used in time`)} className="pp-land"
      style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: '20px', padding: spacing.lg, marginBottom: spacing.lg, display: 'flex', flexDirection: 'column', gap: spacing.md }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, flexWrap: 'wrap' }}>
        <span style={{ fontSize: '14px', fontWeight: 600, color: colors.textSecondary }}>This week</span>
        <button type="button" onClick={() => void hide()}
          style={{ background: 'none', border: 0, color: colors.textSecondary, fontSize: '13px', textDecoration: 'underline', cursor: 'pointer', minHeight: '44px', padding: '0 6px', fontFamily: 'inherit' }}>
          Hide this
        </button>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: spacing.lg, flexWrap: 'wrap' }}>
        <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden="true" style={{ flex: 'none' }}>
          <circle cx="36" cy="36" r="30" fill="none" stroke={colors.border} strokeWidth="8" />
          <g transform="rotate(-90 36 36)">
            <circle className="pp-week-ring" cx="36" cy="36" r="30" fill="none" stroke={colors.primary} strokeWidth="8" strokeLinecap="round"
              style={{ ['--pp-ring-len' as string]: `${ringLen}`, ['--pp-ring-off' as string]: `${ringLen * (1 - share)}` } as CSSProperties} />
          </g>
          <text x="36" y="42" textAnchor="middle" fontSize="20" fontWeight="700" fill={colors.textPrimary}>{Math.round(usedShown)}</text>
        </svg>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: '1 1 220px' }}>
          <span style={{ fontSize: '22px', fontWeight: 700, color: colors.textPrimary }}>{(week.used === 1 ? `${week.used} thing used in time` : `${week.used} things used in time`)}</span>
          <span style={{ fontSize: '14px', color: colors.textSecondary }}>{(week.base === 1 ? `From the 1 thing you checked in on or cooked with` : `From the ${week.base} things you checked in on or cooked with`)}</span>
        </div>
      </div>
      <div style={{ display: 'flex', gap: spacing.sm, flexWrap: 'wrap' }}>
        {week.used_checkin > 0 && tile(week.used_checkin, "used from your check-in", true)}
        {week.cooked > 0 && tile(week.cooked, "used in cooking", true)}
        {week.lost > 0 && tile(week.lost, "lost to waste", false)}
      </div>
      {/* Cooking a recipe or a planned meal takes what it used out of the pantry, and that counts as used in time. */}
      <Link to="/meal-plan" style={{ fontSize: '14px', color: colors.textSecondary, minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>Cooking from your meal plan counts too</Link>
    </section>
  );
}

export default WeeklySummary;
