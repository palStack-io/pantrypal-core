import { useEffect, useState } from 'react';
import { MoveRight } from 'lucide-react';
import { Modal } from '../Modal';
import Select from '../Select';
import { useTheme } from '../../context/ThemeContext';
import { getColors } from '../../colors';
import { MEAL_SLOTS, type MealSlot } from '../../mealplanApi';
import * as format from '../../utils/format';
import { parseLocalDate } from '../../utils/dateUtils';

interface Props {
  open: boolean;
  /** Short line saying what is being placed, e.g. the meal's title. */
  what: string;
  /** ISO days the person can pick from (the visible week). */
  days: string[];
  defaultDate: string;
  defaultSlot: MealSlot;
  confirmLabel: string;
  onConfirm: (date: string, slot: MealSlot) => void;
  onClose: () => void;
}

/**
 * "Move to…" and "Add to…": pick a day and a meal. This is the keyboard and screen-reader path for
 * everything drag and drop does on the board, so no capability is mouse-only.
 */
export function PlaceMealModal({ open, what, days, defaultDate, defaultSlot, confirmLabel, onConfirm, onClose }: Props) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [date, setDate] = useState(defaultDate);
  const [slot, setSlot] = useState<MealSlot>(defaultSlot);
  useEffect(() => { if (open) { setDate(defaultDate); setSlot(defaultSlot); } }, [open, defaultDate, defaultSlot]);

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title="Choose a day and a meal"
      variant="confirm"
      icon={<MoveRight size={22} aria-hidden="true" />}
      confirmLabel={confirmLabel}
      cancelLabel="Cancel"
      onConfirm={() => onConfirm(date, slot)}
      width="420px"
    >
      <p style={{ margin: '0 0 12px', color: colors.textPrimary, fontSize: 15 }}>{what}</p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <label style={{ flex: '1 1 160px', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: colors.textSecondary }}>
          {"Day"}
          <Select value={date} onChange={(e) => setDate(e.target.value)}>
            {days.map((d) => (
              <option key={d} value={d}>{format.date(parseLocalDate(d), { weekday: 'long', month: 'short', day: 'numeric' })}</option>
            ))}
          </Select>
        </label>
        <label style={{ flex: '1 1 140px', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: colors.textSecondary }}>
          {"Meal"}
          <Select value={slot} onChange={(e) => setSlot(e.target.value as MealSlot)}>
            {MEAL_SLOTS.map((s) => <option key={s} value={s}>{(({"breakfast": "Breakfast", "dinner": "Dinner", "lunch": "Lunch", "snack": "Snack"}) as Record<string, string>)[String(s)] ?? ''}</option>)}
          </Select>
        </label>
      </div>
    </Modal>
  );
}

export default PlaceMealModal;
