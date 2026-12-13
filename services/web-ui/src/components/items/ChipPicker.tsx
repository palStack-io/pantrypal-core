import { useState } from 'react';
import { Plus, Check } from 'lucide-react';
import { getColors, spacing, borderRadius, typography } from '../../colors';
import Select from '../Select';
import { useTheme } from '../../context/ThemeContext';
import Glyph from '../ui/Glyph';

/**
 * Pick one value from a short list, as chips.
 *
 * Location and category were `<select>` elements, which hides every option
 * behind a click and gives no sense of how many there are. A household has a
 * handful of each and they are the two fields you set most often, so showing
 * them costs one row and saves the interaction. The current value is visible
 * without opening anything.
 *
 * *** Chips only pay off for a SHORT list. *** Past `maxChips` this renders a
 * Select instead: the demo pantry has 24 categories, which as chips took seven
 * rows and pushed the save button below the fold — strictly worse than the
 * select it replaced. Locations (a handful) stay chips; categories usually do
 * not. Measured on the deployed build, not assumed.
 *
 * Keeps an inline "new" affordance either way, so adding a location does not
 * mean leaving a half-filled form for Settings.
 */
interface ChipPickerProps {
  options: { name: string; emoji?: string }[];
  value: string;
  onChange: (value: string) => void;
  /** Omit to hide the inline add affordance. */
  onCreate?: (name: string) => void;
  createLabel?: string;
  invalid?: boolean;
  ariaLabel: string;
  /** Above this many options, fall back to a Select. */
  maxChips?: number;
}

export function ChipPicker({ options, value, onChange, onCreate, createLabel: createLabelProp, invalid, ariaLabel, maxChips = 12 }: ChipPickerProps) {
  const { isDark, highContrast } = useTheme();
  const createLabel = createLabelProp ?? "New";
  const colors = getColors(isDark, highContrast);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');

  const commit = () => {
    const name = draft.trim();
    if (name && onCreate) {
      onCreate(name);
      onChange(name);
    }
    setDraft('');
    setAdding(false);
  };

  // Too many to show at once — a select is the honest control here.
  if (options.length > maxChips) {
    return (
      <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
        <Select
          aria-label={ariaLabel}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          invalid={invalid}
          style={{ flex: '1 1 160px', minWidth: 0 }}
        >
          <option value="">Choose one…</option>
          {options.map(o => (
            <option key={o.name} value={o.name} translate="no">{o.name}</option>
          ))}
        </Select>
        {onCreate && !adding && (
          <button type="button" onClick={() => setAdding(true)} style={{
            padding: '9px 12px', borderRadius: borderRadius.md, border: `1.5px dashed ${colors.border}`,
            background: 'transparent', color: colors.textSecondary, fontSize: typography.size.sm,
            fontFamily: 'inherit', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px',
          }}>
            <Plus size={13} /> {createLabel}
          </button>
        )}
        {onCreate && adding && (
          <input
            autoFocus value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); commit(); }
              if (e.key === 'Escape') { setDraft(''); setAdding(false); }
            }}
            placeholder={createLabel}
            aria-label={createLabel}
            style={{
              padding: '9px 11px', borderRadius: borderRadius.md, border: `1.5px solid ${colors.primary}`,
              background: colors.card, color: colors.textPrimary, fontSize: typography.size.sm,
              fontFamily: 'inherit', width: '150px',
            }}
          />
        )}
      </div>
    );
  }

  const chip = (selected: boolean) => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: '5px',
    padding: '7px 11px',
    borderRadius: borderRadius.full,
    fontSize: typography.size.sm,
    fontWeight: typography.weight.medium,
    fontFamily: 'inherit',
    cursor: 'pointer',
    border: `1.5px solid ${selected ? colors.primary : colors.border}`,
    background: selected ? colors.primary : colors.card,
    color: selected ? colors.onPrimary : colors.textPrimary,
    transition: 'background 0.12s var(--ease-out), border-color 0.12s var(--ease-out)',
  } as const);

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '6px',
        // An invalid group gets a tinted well rather than a red ring on every
        // chip, which would be unreadable.
        padding: invalid ? spacing.sm : 0,
        borderRadius: borderRadius.md,
        background: invalid ? colors.expiredBg : 'transparent',
      }}
    >
      {options.map((o) => {
        const selected = o.name === value;
        return (
          <button
            key={o.name}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.name)}
            style={chip(selected)}
            translate="no"
          >
            {selected && <Check size={12} strokeWidth={3} />}
            {o.emoji && !selected && <Glyph emoji={o.emoji} size={14} />}
            {o.name}
          </button>
        );
      })}

      {onCreate && !adding && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          style={{
            ...chip(false),
            borderStyle: 'dashed',
            color: colors.textSecondary,
            background: 'transparent',
          }}
        >
          <Plus size={12} /> {createLabel}
        </button>
      )}

      {onCreate && adding && (
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); commit(); }
            if (e.key === 'Escape') { setDraft(''); setAdding(false); }
          }}
          placeholder={createLabel}
          aria-label={createLabel}
          style={{
            padding: '6px 10px',
            borderRadius: borderRadius.full,
            border: `1.5px solid ${colors.primary}`,
            background: colors.card,
            color: colors.textPrimary,
            fontSize: typography.size.sm,
            fontFamily: 'inherit',
            width: '130px',
          }}
        />
      )}
    </div>
  );
}

export default ChipPicker;
