import { useState, useEffect, type ReactNode } from 'react';
import { Search, X, SlidersHorizontal } from 'lucide-react';
import { getColors, borderRadius, spacing } from '../colors';
import { useDebounce } from '../hooks/useDebounce';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useTheme } from '../context/ThemeContext';
import Select from './Select';

interface Filters {
  search?: string;
  location?: string;
  category?: string;
  expiryStatus?: string;
  [key: string]: string | undefined;
}

interface FilterPanelProps {
  filters: Filters;
  onFilterChange: (f: Partial<Filters>) => void;
  locations: string[];
  categories: string[];
  // When a sidebar view (e.g. Expiring Soon / Expired) drives the list, the
  // Expiry Status control reflects that view and is disabled to avoid showing
  // a contradictory "All Items".
  expiryStatusValue?: string;
  expiryStatusDisabled?: boolean;
  // Location/Category can also be set from the sidebar; passing the effective
  // value keeps the dropdowns showing the same active filter as the sidebar.
  locationValue?: string;
  categoryValue?: string;
  /** Page controls at the end of the one row (Inventory: Group by and the card/list switch; option A 2026-12-03, one
   *  row 2026-12-08). On a phone they take their own line. */
  trailing?: ReactNode;
}

export function FilterPanel({ filters, onFilterChange, locations, categories, expiryStatusValue, expiryStatusDisabled, locationValue, categoryValue, trailing }: FilterPanelProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [searchInput, setSearchInput] = useState(filters.search || '');
  const debouncedSearch = useDebounce(searchInput, 300);

  // On a phone the four controls stacked into a card taller than the screen, so the first
  // thing a visitor saw was filters and no items. Search stays; the three dropdowns fold
  // behind one button (and open by themselves when one of them is already narrowing the list).
  const isPhone = useMediaQuery('(max-width: 600px)');
  // Flex wraps by each control's natural width, before any shrinking, so a plain wrapping row broke at laptop widths.
  // From 1180px (a laptop with the side nav) the row never wraps and the controls shrink to their minimums instead; between a phone and that, it wraps.
  const roomForOneRow = useMediaQuery('(min-width: 1180px)');
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (debouncedSearch !== (filters.search || '')) {
      onFilterChange({ search: debouncedSearch });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  useEffect(() => {
    if (!filters.search) setSearchInput('');
  }, [filters.search]);

  // *** FOUR BUCKETS, AND THEY ARE THE SERVER'S FOUR. ***
  // This used to offer six overlapping options -- "warning (3-7)" and
  // "critical (0-3)" were both subsets of "expiring (0-7)", so three entries
  // could describe the same item and none of them matched what the sidebar
  // counted or what the Insights donut drew. Filtering is now done by
  // /api/items?expiry=..., which knows exactly these four, so the control, the
  // badge, the donut and the query finally agree.
  const expiryOptions = [
    { value: 'all', label: "Any date" },
    { value: 'expired', label: "Expired" },
    { value: 'expiring', label: "Expiring soon (0-7 days)" },
    { value: 'fresh', label: "Fresh (7+ days)" },
    { value: 'none', label: "No expiry date" },
  ];

  const selectsActive = !!(filters.location || filters.category || (filters.expiryStatus && filters.expiryStatus !== 'all'))
    || !!(locationValue || categoryValue || (expiryStatusValue && expiryStatusValue !== 'all'));
  const showSelects = !isPhone || expanded || selectsActive;
  // expiryStatus starts undefined, which used to count as active, so "Clear all" never went away.
  const hasActiveFilters = !!(filters.search || filters.location || filters.category || (filters.expiryStatus && filters.expiryStatus !== 'all'));
  const inputStyle = { width: '100%', padding: `0 ${spacing.md} 0 36px`, border: `1px solid ${colors.border}`, borderRadius: borderRadius.md, fontSize: '14px', backgroundColor: colors.card, color: colors.textPrimary, boxSizing: 'border-box' as const, height: '44px', lineHeight: '1.4', fontFamily: 'inherit' };

  // ONE row on a wide screen (Harun 2026-12-08, "a single line so we dont use more space"): search, the three filters,
  // Clear all, then the page's view controls (Group by, card/list). The filters shrink before anything wraps, so a
  // narrow window wraps the row instead of clipping it. No card and no heading (polish 2026-11-30): the controls name
  // themselves and keep their accessible labels. On a phone the three filters fold behind one button and the view
  // controls take their own line.
  const trailingBox = trailing ? (
    <div data-testid="filter-trailing" style={{ display: 'flex', alignItems: 'center', gap: spacing.sm, ...(isPhone ? { flex: '1 1 100%', justifyContent: 'space-between' } : { flex: '0 0 auto', marginLeft: 'auto' }) }}>
      {trailing}
    </div>
  ) : null;
  const selectFlex = isPhone ? '1 1 100%' : '0 1 160px';
  const selects = showSelects ? (
    <div id="inventory-filter-selects" style={{ display: 'flex', flexWrap: isPhone ? 'wrap' : 'nowrap', gap: spacing.sm, flex: isPhone ? '1 1 100%' : '0 1 auto', minWidth: 0 }}>
      <div style={{ flex: selectFlex, minWidth: isPhone ? 0 : '108px' }}>
        <Select aria-label="Filter by location" value={locationValue ?? (filters.location || '')} onChange={(e) => onFilterChange({ location: e.target.value })}>
          <option value="">All places</option>
          {locations.map(loc => <option key={loc} value={loc}>{loc}</option>)}
        </Select>
      </div>
      <div style={{ flex: selectFlex, minWidth: isPhone ? 0 : '108px' }}>
        <Select aria-label="Filter by category" value={categoryValue ?? (filters.category || '')} onChange={(e) => onFilterChange({ category: e.target.value })}>
          <option value="">All kinds</option>
          {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
        </Select>
      </div>
      <div style={{ flex: selectFlex, minWidth: isPhone ? 0 : '108px' }}>
        <Select
          aria-label="Filter by expiry status"
          value={expiryStatusValue ?? (filters.expiryStatus || 'all')}
          onChange={(e) => onFilterChange({ expiryStatus: e.target.value })}
          disabled={expiryStatusDisabled}
          title={expiryStatusDisabled ? "Set by the current view — choose All items in the side nav to change" : undefined}
        >
          {expiryOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
        </Select>
      </div>
    </div>
  ) : null;
  const clearAll = hasActiveFilters ? (
    <button type="button" onClick={() => onFilterChange({})} style={{ background: 'none', border: 0, cursor: 'pointer', minHeight: '44px', padding: `0 ${spacing.sm}`, display: 'flex', alignItems: 'center', gap: spacing.xs, fontSize: '14px', fontWeight: 500, color: colors.textSecondary, fontFamily: 'inherit', whiteSpace: 'nowrap', flexShrink: 0 }}>
      <X size={16} aria-hidden="true" /> Clear
    </button>
  ) : null;
  const search = (
    <div style={{ position: 'relative', flex: isPhone ? '1 1 0' : '1 1 200px', minWidth: isPhone ? 0 : '160px' }}>
      <Search size={16} aria-hidden="true" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: colors.textSecondary, pointerEvents: 'none' }} />
      <input type="text" inputMode="search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search your pantry" aria-label="Search items" style={inputStyle} />
    </div>
  );
  const row = { display: 'flex', flexWrap: 'wrap' as const, gap: spacing.sm, alignItems: 'center' };

  if (!isPhone) {
    return (
      <div role="search" style={{ ...row, flexWrap: roomForOneRow ? 'nowrap' : 'wrap', marginBottom: spacing.lg }}>
        {search}
        {selects}
        {clearAll}
        {trailingBox}
      </div>
    );
  }
  return (
    <div role="search" style={{ display: 'flex', flexDirection: 'column', gap: spacing.sm, marginBottom: spacing.lg }}>
      <div style={row}>
        {search}
        {!selectsActive && (
          <button type="button" onClick={() => setExpanded(e => !e)} aria-expanded={expanded} aria-controls="inventory-filter-selects"
            aria-label={expanded ? "Fewer filters" : "More filters"} title={expanded ? "Fewer filters" : "More filters"}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', flexShrink: 0, background: expanded ? colors.cardHover : colors.card, border: `1px solid ${colors.border}`, borderRadius: borderRadius.md, color: colors.textSecondary, cursor: 'pointer' }}>
            <SlidersHorizontal size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      {(selects || clearAll || trailingBox) && (
        <div style={row}>
          {selects}
          {clearAll}
          {trailingBox}
        </div>
      )}
    </div>
  );
}

export default FilterPanel;
