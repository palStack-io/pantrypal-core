import { Trash2, Download, X, ShoppingCart } from 'lucide-react';
import { getColors, borderRadius, spacing, getShadows } from '../colors';
import { useTheme } from '../context/ThemeContext';

interface BulkActionsProps {
  selectedCount: number;
  onDelete: () => void;
  onExport: () => void;
  onClear: () => void;
  onAddToShoppingList: () => void;
}

/**
 * The bar that appears while items are selected.
 *
 * 2026-11-29 (polish pass): it used to be three filled buttons in the status colours (green, blue, red) on a bar
 * that read the LIGHT palette in both themes. Now it follows the theme, has one filled action (add to the shopping
 * list, the thing people select items for) and the rest are outline buttons. Delete keeps its red only in the ink.
 * The Inventory page hides its Add buttons while this bar shows, so the two never sit on top of each other.
 */
export function BulkActions({ selectedCount, onDelete, onExport, onClear, onAddToShoppingList }: BulkActionsProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const shadows = getShadows(isDark);
  if (selectedCount === 0) return null;

  const base = {
    display: 'flex', alignItems: 'center', gap: spacing.xs, height: '40px', padding: `0 ${spacing.md}`,
    borderRadius: borderRadius.md, fontSize: '14px', fontWeight: 600, cursor: 'pointer', font: 'inherit',
  } as const;
  const outline = { ...base, background: 'transparent', border: `1px solid ${colors.borderDark}`, color: colors.textPrimary };

  return (
    <div
      className="bottom-docked"
      role="toolbar"
      aria-label={(selectedCount === 1 ? `${selectedCount} item selected` : `${selectedCount} items selected`)}
      style={{
        position: 'fixed', left: '50%', transform: 'translateX(-50%)',
        backgroundColor: isDark ? colors.cardHover : colors.card, color: colors.textPrimary,
        border: `1px solid ${colors.borderDark}`,
        borderRadius: borderRadius.lg, boxShadow: shadows.large,
        padding: `${spacing.sm} ${spacing.sm} ${spacing.sm} ${spacing.lg}`,
        display: 'flex', alignItems: 'center', gap: spacing.md, zIndex: 100, maxWidth: 'calc(100vw - 32px)', flexWrap: 'wrap',
      }}
    >
      <div style={{ fontSize: '14px', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
        {(selectedCount === 1 ? `${selectedCount} item selected` : `${selectedCount} items selected`)}
      </div>
      <div style={{ display: 'flex', gap: spacing.sm, flexWrap: 'wrap' }}>
        <button type="button" onClick={onAddToShoppingList} style={{ ...base, border: 'none', background: colors.primary, color: colors.onPrimary }}>
          <ShoppingCart size={16} aria-hidden="true" /> Add to shopping list
        </button>
        <button type="button" onClick={onExport} style={outline}>
          <Download size={16} aria-hidden="true" /> Export
        </button>
        <button type="button" onClick={onDelete} style={{ ...outline, color: colors.danger }}>
          <Trash2 size={16} aria-hidden="true" /> Delete
        </button>
        <button type="button" onClick={onClear} aria-label="Clear selection" style={{ ...outline, padding: 0, width: '40px', justifyContent: 'center', color: colors.textSecondary }}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export default BulkActions;
