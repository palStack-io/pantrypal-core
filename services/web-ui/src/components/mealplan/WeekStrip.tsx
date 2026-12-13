import { useRef, useState } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { getColors, borderRadius } from '../../colors';
import type { MealPlanEntry, MealSlot } from '../../mealplanApi';
import * as format from '../../utils/format';
import { toLocalISODate } from '../../utils/dateUtils';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { DRAG_TYPE, chipSummary, decodeDrag, type DragPayload, type Ghost } from '../../utils/mealplan';

interface Props {
  days: Date[];
  entries: MealPlanEntry[];
  ghosts: Ghost[];
  openIso: string;
  todayIso: string;
  /** Days a meal just landed on: their chip pulses once (the shared "day warm" moment). */
  freshDates: Set<string>;
  onOpen: (iso: string) => void;
  onDrop: (payload: DragPayload, iso: string, slot: MealSlot) => void;
}

/**
 * The week at a glance: seven chips, each saying what the day's dinner is. A chip opens that day, and is a drop
 * target: a meal dropped on it moves there (keeping its slot), a recipe idea is added as dinner. Arrow keys move
 * focus along the strip; Enter or Space opens.
 */
export function WeekStrip({ days, entries, ghosts, openIso, todayIso, freshDates, onOpen, onDrop }: Props) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [over, setOver] = useState<string | null>(null);
  // On a phone a seventh of the width cut every meal to one letter ("W…"), polish 2026-11-30: there the chip is the
  // day and its date, with a dot when something is planned; the open day's card below says what it is.
  const phone = useMediaQuery('(max-width: 639px)');

  const focusAt = (i: number) => refs.current[Math.max(0, Math.min(days.length - 1, i))]?.focus();

  const drop = (ev: React.DragEvent, iso: string) => {
    const payload = decodeDrag(ev.dataTransfer.getData(DRAG_TYPE));
    setOver(null);
    if (!payload) return;
    ev.preventDefault();
    if (payload.kind === 'recipe') { onDrop(payload, iso, 'dinner'); return; }
    const entry = entries.find((e) => e.id === payload.id);
    if (!entry || entry.plan_date === iso) return; // same day: nothing to do
    onDrop(payload, iso, entry.slot);
  };

  return (
    <div role="group" aria-label="Week" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: phone ? 4 : 8 }}>
      {days.map((d, i) => {
        const iso = toLocalISODate(d);
        const s = chipSummary(iso, entries, ghosts);
        const isOpen = iso === openIso;
        const isToday = iso === todayIso;
        const idea = s.kind === 'dinner' && s.idea;
        const summary = s.kind === 'dinner'
          ? `${s.title}${s.extra > 0 ? ` +${s.extra}` : ''}`
          : s.kind === 'meals' ? ((s.count) === 1 ? `${s.count} meal` : `${s.count} meals`) : "Nothing planned";
        const long = format.date(d, { weekday: 'long', month: 'long', day: 'numeric' });
        return (
          <button
            key={iso}
            ref={(el) => { refs.current[i] = el; }}
            type="button"
            aria-pressed={isOpen}
            aria-label={`${long}: ${idea ? `${summary}, ${"idea"}` : summary}`}
            tabIndex={isOpen ? 0 : -1}
            className={freshDates.has(iso) ? 'pp-day-warm' : undefined}
            onClick={() => onOpen(iso)}
            onKeyDown={(ev) => {
              if (ev.key === 'ArrowRight') { ev.preventDefault(); focusAt(i + 1); }
              else if (ev.key === 'ArrowLeft') { ev.preventDefault(); focusAt(i - 1); }
              else if (ev.key === 'Home') { ev.preventDefault(); focusAt(0); }
              else if (ev.key === 'End') { ev.preventDefault(); focusAt(days.length - 1); }
            }}
            onDragOver={(ev) => {
              if (!Array.from(ev.dataTransfer.types).includes(DRAG_TYPE)) return;
              ev.preventDefault();
              setOver(iso);
            }}
            onDragLeave={() => setOver((o) => (o === iso ? null : o))}
            onDrop={(ev) => drop(ev, iso)}
            style={{
              minWidth: 0, textAlign: phone ? 'center' : 'left', cursor: 'pointer', font: 'inherit', padding: phone ? '8px 2px' : '8px 10px', borderRadius: borderRadius.lg,
              display: 'flex', flexDirection: 'column', alignItems: phone ? 'center' : 'stretch', gap: 2, color: colors.textPrimary, minHeight: '56px',
              background: isOpen ? colors.accentBg : colors.card,
              border: idea ? `1.5px dashed ${colors.primary}` : `${isToday ? 2 : 1}px solid ${isToday ? colors.primary : colors.border}`,
              outline: over === iso ? `2px dashed ${colors.primary}` : 'none', outlineOffset: 2,
            }}
          >
            {phone ? (
              <>
                <span style={{ fontSize: 12, fontWeight: 600, color: colors.textSecondary }}>{format.date(d, { weekday: 'narrow' })}</span>
                <span style={{ fontSize: 16, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{format.date(d, { day: 'numeric' })}</span>
                <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', background: s.kind === 'nothing' ? 'transparent' : idea ? colors.textSecondary : colors.primary }} />
              </>
            ) : (
              <>
                <span style={{ fontSize: 12, fontWeight: isToday || isOpen ? 700 : 600, color: colors.textSecondary }}>
                  {format.date(d, { weekday: 'short', day: 'numeric' })}
                </span>
                <span style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: s.kind === 'nothing' ? colors.textSecondary : colors.textPrimary }}>
                  {summary}
                </span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}

export default WeekStrip;
