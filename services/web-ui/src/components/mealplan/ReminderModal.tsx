import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { Modal } from '../Modal';
import { useTheme } from '../../context/ThemeContext';
import { getColors, borderRadius } from '../../colors';
import type { MealPlanEntry } from '../../mealplanApi';

interface Props {
  entry: MealPlanEntry | null;
  /** The reminder time to suggest when none is set: an hour before the meal. */
  suggestedTime: string;
  onSave: (entry: MealPlanEntry, cue: string, remindTime: string) => void;
  onClose: () => void;
}

/**
 * "When will you cook this?" An if-then cue in the person's own words ("after work") and ONE reminder, delivered
 * by their calendar. Leaving the time empty means no reminder; there is no streak, no repeat, no second nudge.
 */
export function ReminderModal({ entry, suggestedTime, onSave, onClose }: Props) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [cue, setCue] = useState('');
  const [time, setTime] = useState('');
  useEffect(() => { if (entry) { setCue(entry.cue ?? ''); setTime(entry.remind_time ?? ''); } }, [entry]);
  const field = { minHeight: 40, padding: '0 10px', borderRadius: borderRadius.md, border: `1.5px solid ${colors.borderDark}`, background: colors.card, color: colors.textPrimary, font: 'inherit' } as const;
  return (
    <Modal
      isOpen={!!entry}
      onClose={onClose}
      title="When will you cook this?"
      variant="confirm"
      icon={<Bell size={22} aria-hidden="true" />}
      confirmLabel="Save"
      cancelLabel="Cancel"
      onConfirm={() => entry && onSave(entry, cue.trim(), time)}
      width="440px"
    >
      <p style={{ margin: '0 0 12px', color: colors.textPrimary, fontSize: 15 }}>{entry?.title}</p>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: colors.textSecondary, marginBottom: 12 }}>
        {"I'll cook it when…"}
        <input type="text" maxLength={160} value={cue} onChange={(e) => setCue(e.target.value)} placeholder="after work, when the kids are at practice" style={field} />
      </label>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: colors.textSecondary }}>
        {"Remind me at"}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} style={field} />
          <button type="button" onClick={() => setTime(suggestedTime)} style={{ ...field, cursor: 'pointer', fontWeight: 600 }}>{`1 hour before (${suggestedTime})`}</button>
          {time && <button type="button" onClick={() => setTime('')} style={{ ...field, cursor: 'pointer' }}>No reminder</button>}
        </div>
      </label>
      <p style={{ margin: '12px 0 0', fontSize: 12, color: colors.textSecondary }}>One reminder through your calendar, once. Add the calendar from Export and it will show up there.</p>
    </Modal>
  );
}

export default ReminderModal;
