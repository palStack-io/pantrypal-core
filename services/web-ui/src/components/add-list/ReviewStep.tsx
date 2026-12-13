import { spacing, borderRadius } from '../../colors';
import type { ColorScheme } from '../../colors';
import type { ReviewItem } from './types';
import Select from '../Select';
import Checkbox from '../Checkbox';

const CATEGORIES = [
  // i18n-ignore-start: the category VALUES stored on items -- data, not copy (localised category names are a later feature)
  'Produce', 'Dairy', 'Meat & Seafood', 'Frozen', 'Bakery', 'Breakfast', 'Snacks',
  'Beverages', 'Coffee & Tea', 'Wine & Spirits', 'Condiments', 'Baking',
  'Pasta & Grains', 'Canned Goods', 'Oils & Vinegars', 'Spices', 'Deli',
  'International', 'Household', 'Cleaning', 'Personal Care', 'Health',
  'Baby', 'Pet Food', 'Uncategorized',
  // i18n-ignore-end
];

const PACKAGE_UNITS = [
  '', 'oz', 'fl_oz', 'lb', 'g', 'kg', 'ml', 'l', 'cup', 'pt', 'qt', 'gal', 'count', 'dozen',
];

interface ReviewStepProps {
  items: ReviewItem[];
  visibleItems: ReviewItem[];
  colors: ColorScheme;
  isDark: boolean;
  borderColor: string;
  inputStyle: React.CSSProperties;
  selectStyle: React.CSSProperties;
  updateItem: (idx: number, patch: Partial<ReviewItem>) => void;
  wrongItemsChecked: boolean;
  setWrongItemsChecked: (v: boolean) => void;
}

const DUPLICATE_ACTIONS = ['merge', 'add'] as const;

// Research wave 5: where a line goes (the scan guesses from the category; the person can change it). Stored values.
// i18n-ignore-start: location VALUES stored on items -- data, labels come from scanreview.places
const PLACES = ['Refrigerator', 'Pantry', 'Freezer'];
// i18n-ignore-end

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export default function ReviewStep({
  items, visibleItems, colors, isDark, borderColor,
  inputStyle, selectStyle, updateItem, wrongItemsChecked, setWrongItemsChecked,
}: ReviewStepProps) {
  const anyGuess = items.some((it) => !it.deleted && (it.date_source === 'estimate' || (it.line_total_cents == null && it.estimate?.price)));
  // Research wave 5: the "about" notes under a line's price and date, each naming where it came from.
  const priceNote = (item: ReviewItem) => {
    const p = item.estimate?.price;
    if (item.line_total_cents != null || !p) return null;
    const amount = p.unit ? `${money(p.cents)} a ${(({"dozen": "dozen", "gallon": "gallon", "lb": "lb"}) as Record<string, string>)[String(p.unit)] ?? ''}` : money(p.cents);
    return `about ${amount}, ${(({"receipt": "from the list", "yours": "your last price"}) as Record<string, string>)[String(p.source)] ?? ''}`;
  };
  const dateNote = (item: ReviewItem) => {
    const d = item.estimate?.date;
    if (!item.expiry_date) return d?.source === 'package' ? "Use the date on the package." : "No date yet: add one?";
    if (item.date_source !== 'estimate' || !d) return null;
    return d.rough ? "about, a rough guess for this kind of food" : `about, ${(({"category": "a rough guess", "foodkeeper": "from the USDA guide", "package": "use the date on the package", "receipt": "from the list"}) as Record<string, string>)[String(d.source)] ?? ''}`;
  };
  const note = { margin: 0, fontSize: '12px', color: colors.textTertiary } as const;
  return (
    <>
      {anyGuess && (
        <p style={{ margin: `0 0 ${spacing.md}`, fontSize: '13px', color: colors.textSecondary }}>These are our best guesses. Fix anything that's off.</p>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.md }}>
        {items.map((item, idx) => item.deleted ? null : (
          <div
            key={idx}
            style={{
              border: `1px solid ${borderColor}`,
              borderRadius: borderRadius.lg,
              padding: spacing.md,
              backgroundColor: colors.background,
            }}
          >
            {/* Duplicate badge + merge/add toggle */}
            {item.duplicate_of && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: spacing.sm,
                marginBottom: spacing.sm, flexWrap: 'wrap',
              }}>
                <span style={{
                  fontSize: '12px', fontWeight: '700', padding: '2px 8px',
                  borderRadius: '20px',
                  backgroundColor: isDark ? 'rgba(217,119,6,0.15)' : '#fffbeb',
                  color: colors.warning,
                  border: `1px solid ${isDark ? 'rgba(217,119,6,0.3)' : '#fde68a'}`,
                }}>
                  Already in pantry
                </span>
                <div style={{ display: 'flex', gap: '4px' }}>
                  {DUPLICATE_ACTIONS.map(action => (
                    <button
                      key={action}
                      onClick={() => updateItem(idx, { action })}
                      style={{
                        padding: '2px 10px', fontSize: '12px', fontWeight: '600',
                        borderRadius: borderRadius.md, cursor: 'pointer',
                        border: `1.5px solid ${item.action === action ? colors.primary : colors.border}`,
                        backgroundColor: item.action === action
                          ? (isDark ? 'rgba(217,119,6,0.15)' : colors.accentBg)
                          : 'transparent',
                        color: item.action === action ? colors.primary : colors.textSecondary,
                        transition: 'color 0.15s var(--ease-out), background-color 0.15s var(--ease-out), border-color 0.15s var(--ease-out), box-shadow 0.15s var(--ease-out), opacity 0.15s var(--ease-out), transform 0.15s var(--ease-out)',
                      }}
                    >
                      {action === 'merge' ? "Merge qty" : "Add new"}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Fields grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: spacing.sm, marginBottom: spacing.sm }}>
              <div style={{ gridColumn: '1 / -1' }}>
                <input
                  style={inputStyle}
                  value={item.name}
                  onChange={e => updateItem(idx, { name: e.target.value })}
                  placeholder="Item name"
                />
              </div>
              <input
                style={inputStyle}
                value={item.brand ?? ''}
                onChange={e => updateItem(idx, { brand: e.target.value || null })}
                placeholder="Brand (optional)"
              />
              <Select
                aria-label={`Category for ${item.name}`}
                style={selectStyle}
                value={item.category}
                onChange={e => updateItem(idx, { category: e.target.value })}
              >
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </Select>
              <div style={{ display: 'flex', alignItems: 'center', gap: spacing.xs }}>
                <label style={{ fontSize: '12px', color: colors.textSecondary, whiteSpace: 'nowrap' }}>Qty:</label>
                <input
                  type="number"
                  style={{ ...inputStyle, width: '80px' }}
                  min={1}
                  value={item.quantity}
                  onChange={e => updateItem(idx, { quantity: Math.max(1, parseInt(e.target.value) || 1) })}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: spacing.xs, flexWrap: 'wrap' }}>
                <label style={{ fontSize: '12px', color: colors.textSecondary, whiteSpace: 'nowrap' }}>Package:</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  style={{ ...inputStyle, width: '88px' }}
                  value={item.package_quantity ?? ''}
                  onChange={e => updateItem(idx, { package_quantity: e.target.value ? parseFloat(e.target.value) : null })}
                  placeholder="Size"
                />
                <Select
                  aria-label={`Package unit for ${item.name}`}
                  style={{ ...selectStyle, width: '96px' }}
                  value={item.package_unit ?? ''}
                  onChange={e => updateItem(idx, { package_unit: e.target.value || null })}
                >
                  {PACKAGE_UNITS.map(unit => <option key={unit || 'none'} value={unit}>{unit || "unit"}</option>)}
                </Select>
              </div>
              {/* Research wave 4 (5f part B): the price printed on this line, as read; correct it or clear it */}
              <div style={{ display: 'flex', alignItems: 'center', gap: spacing.xs }}>
                <label htmlFor={`paid-${idx}`} style={{ fontSize: '12px', color: colors.textSecondary, whiteSpace: 'nowrap' }}>Paid</label>
                <input
                  id={`paid-${idx}`}
                  data-testid={`paid-${idx}`}
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  style={{ ...inputStyle, width: '96px' }}
                  value={item.line_total_cents != null ? (item.line_total_cents / 100).toFixed(2) : ''}
                  onChange={e => {
                    const v = parseFloat(e.target.value);
                    updateItem(idx, { line_total_cents: Number.isFinite(v) && v > 0 ? Math.round(v * 100) : null, price_source: 'typed' });
                  }}
                  placeholder="No price"
                />
                {priceNote(item) && <span style={note}>{priceNote(item)}</span>}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: spacing.xs }}>
                <label htmlFor={`expires-${idx}`} style={{ fontSize: '12px', color: colors.textSecondary, whiteSpace: 'nowrap' }}>Expires:</label>
                <input
                  id={`expires-${idx}`}
                  type="date"
                  aria-label={`Expires: ${item.name}`}
                  style={{ ...inputStyle, flex: 1, minWidth: 0 }}
                  value={item.expiry_date ?? ''}
                  onChange={e => updateItem(idx, { expiry_date: e.target.value || null, date_source: 'typed', foodkeeper_id: null })}
                />
              </div>
              {dateNote(item) && <p className="pp-land" style={note}>{dateNote(item)}</p>}
              <div style={{ display: 'flex', alignItems: 'center', gap: spacing.xs }}>
                <Select
                  aria-label={`Where it goes: ${item.name}`}
                  style={selectStyle}
                  value={item.location ?? 'Pantry'}
                  onChange={e => updateItem(idx, item.date_source === 'estimate'
                    // An estimated date was for the old place (a freezer time must never travel to the fridge): clear it
                    ? { location: e.target.value, expiry_date: null, date_source: null, foodkeeper_id: null }
                    : { location: e.target.value })}
                >
                  {PLACES.map((p) => <option key={p} value={p}>{(({"Freezer": "Freezer", "Pantry": "Pantry", "Refrigerator": "Fridge"}) as Record<string, string>)[String(p)] ?? ''}</option>)}
                </Select>
              </div>
            </div>

            {/* Delete row button */}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                onClick={() => updateItem(idx, { deleted: true })}
                title="Remove this item"
                style={{
                  background: 'none', border: 'none', cursor: 'pointer',
                  color: colors.textTertiary, fontSize: '12px',
                  padding: '2px 6px', borderRadius: borderRadius.sm,
                  transition: 'color 0.15s var(--ease-out)',
                }}
                onMouseEnter={e => (e.currentTarget.style.color = colors.danger)}
                onMouseLeave={e => (e.currentTarget.style.color = colors.textTertiary)}
              >
                Remove
              </button>
            </div>
          </div>
        ))}
      </div>

      {visibleItems.length === 0 && (
        <p style={{ textAlign: 'center', color: colors.textTertiary, fontSize: '14px', marginTop: spacing.xl }}>
          All items removed. Click Rescan to try again.
        </p>
      )}

      <div style={{ marginTop: spacing.lg }}>
        <Checkbox
          checked={wrongItemsChecked}
          onChange={setWrongItemsChecked}
          label="Some of these were wrong — help us improve"
        />
      </div>
    </>
  );
}
