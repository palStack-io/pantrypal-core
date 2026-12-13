import { getColors, spacing, borderRadius } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { SettingsSection } from './index';
import { EmojiPickerPopover } from './EmojiPickerPopover';
import { Check, MapPin, Pencil, Tag, Trash2, X } from 'lucide-react';
import { useItems } from '../../hooks/useItems';
import Glyph from '../ui/Glyph';

interface PreferencesTabProps {
  locations: any[];
  editingLocation: any;
  editLocationValue: string;
  setEditLocationValue: (v: string) => void;
  saveEditLocation: () => void;
  cancelEditLocation: () => void;
  editLocationEmoji: string;
  setEditLocationEmoji: (v: string) => void;
  startEditLocation: (location: any) => void;
  removeLocation: (location: any) => void;
  newLocationEmoji: string;
  setNewLocationEmoji: (v: string) => void;
  newLocation: string;
  setNewLocation: (v: string) => void;
  addLocation: () => void;
  categories: any[];
  editingCategory: any;
  editCategoryValue: string;
  setEditCategoryValue: (v: string) => void;
  saveEditCategory: () => void;
  cancelEditCategory: () => void;
  editCategoryEmoji: string;
  setEditCategoryEmoji: (v: string) => void;
  startEditCategory: (category: any) => void;
  removeCategory: (category: any) => void;
  newCategoryEmoji: string;
  setNewCategoryEmoji: (v: string) => void;
  newCategory: string;
  setNewCategory: (v: string) => void;
  addCategory: () => void;
  savePreferences: () => void;
}

const countBy = (items: { location?: string | null; category?: string | null }[], key: 'location' | 'category') => {
  const out: Record<string, number> = {};
  items.forEach((i) => { const v = i[key]; if (v) out[v] = (out[v] || 0) + 1; });
  return out;
};

export function PreferencesTab({
  locations,
  editingLocation,
  editLocationValue,
  setEditLocationValue,
  saveEditLocation,
  cancelEditLocation,
  editLocationEmoji,
  setEditLocationEmoji,
  startEditLocation,
  removeLocation,
  newLocationEmoji,
  setNewLocationEmoji,
  newLocation,
  setNewLocation,
  addLocation,
  categories,
  editingCategory,
  editCategoryValue,
  setEditCategoryValue,
  saveEditCategory,
  cancelEditCategory,
  editCategoryEmoji,
  setEditCategoryEmoji,
  startEditCategory,
  removeCategory,
  newCategoryEmoji,
  setNewCategoryEmoji,
  newCategory,
  setNewCategory,
  addCategory,
  savePreferences,
}: PreferencesTabProps) {
  const { items } = useItems();
  const locationCounts = countBy(items, 'location');
  const categoryCounts = countBy(items, 'category');
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  return (
    <>
      <SettingsSection icon={MapPin} title="Locations" description="Manage your storage locations.">

        {locations.map((location, index) => (
          <div key={index} style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: spacing.md,
            backgroundColor: colors.background,
            borderRadius: borderRadius.sm,
            marginBottom: spacing.xs,
          }}>
            {editingLocation && editingLocation.name === location.name ? (
              <>
                <EmojiPickerPopover value={editLocationEmoji} onChange={setEditLocationEmoji} />
                <input
                  type="text"
                  value={editLocationValue}
                  onChange={(e) => setEditLocationValue(e.target.value)}
                  onKeyPress={(e) => {
                    if (e.key === 'Enter') saveEditLocation();
                    if (e.key === 'Escape') cancelEditLocation();
                  }}
                  autoFocus
                  style={{
                    flex: 1,
                    padding: spacing.sm,
                    borderRadius: borderRadius.sm,
                    border: `2px solid ${colors.primary}`,
                    fontSize: '16px',
                    backgroundColor: colors.card,
                    color: colors.textPrimary,
                    marginRight: spacing.sm,
                  }}
                />
                <div style={{ display: 'flex', gap: spacing.xs }}>
                  <button
                    onClick={saveEditLocation}
                    aria-label="Save"
                    style={{
                      background: colors.primary,
                      border: 'none',
                      fontSize: '14px',
                      color: colors.onPrimary,
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      padding: `${spacing.xs} ${spacing.sm}`,
                      borderRadius: borderRadius.sm,
                    }}
                  >
                    <Check size={16} aria-hidden="true" />
                  </button>
                  <button
                    onClick={cancelEditLocation}
                    aria-label="Cancel"
                    style={{
                      background: colors.border,
                      border: 'none',
                      fontSize: '14px',
                      color: colors.textPrimary,
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      padding: `${spacing.xs} ${spacing.sm}`,
                      borderRadius: borderRadius.sm,
                    }}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <span style={{ marginRight: spacing.sm, display: 'inline-flex', color: colors.textSecondary }}><Glyph emoji={location.emoji} size={20} /></span>
                <span translate="no" style={{ flex: 1, fontSize: '16px', color: colors.textPrimary }}>{location.name}</span>
                <span style={{ fontSize: '13px', color: colors.textSecondary, marginRight: spacing.md, fontVariantNumeric: 'tabular-nums' }}>
                  {locationCounts[location.name] ? (locationCounts[location.name] === 1 ? `${locationCounts[location.name]} item` : `${locationCounts[location.name]} items`) : "empty"}
                </span>
                <div style={{ display: 'flex', gap: spacing.xs }}>
                  <button
                    onClick={() => startEditLocation(location)}
                    style={{
                      background: 'none',
                      border: 'none',
                      fontSize: '18px',
                      color: colors.textSecondary,
                      cursor: 'pointer',
                      padding: spacing.xs,
                    }}
                    title="Edit location"
                    aria-label="Edit location"
                  >
                    <Pencil size={16} aria-hidden="true" />
                  </button>
                  <button
                    onClick={() => removeLocation(location)}
                    style={{
                      background: 'none',
                      border: 'none',
                      fontSize: '20px',
                      color: colors.danger,
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      padding: spacing.xs,
                    }}
                    title="Delete location"
                    aria-label="Delete location"
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>
              </>
            )}
          </div>
        ))}

        <div style={{ display: 'flex', gap: spacing.sm, marginTop: spacing.md, alignItems: 'center' }}>
          <EmojiPickerPopover value={newLocationEmoji} onChange={setNewLocationEmoji} />
          <input
            type="text"
            value={newLocation}
            onChange={(e) => setNewLocation(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && addLocation()}
            placeholder="New location name"
            style={{
              flex: 1,
              padding: spacing.md,
              borderRadius: borderRadius.md,
              border: `2px solid ${colors.border}`,
              fontSize: '16px',
              backgroundColor: colors.card,
              color: colors.textPrimary,
            }}
          />
          <button
            onClick={addLocation}
            style={{
              padding: `${spacing.sm} ${spacing.lg}`,
              borderRadius: borderRadius.md,
              border: 'none',
              background: colors.primary,
              color: colors.onPrimary,
              fontWeight: 'bold',
              cursor: 'pointer',
            }}
          >
            + Add
          </button>
        </div>
      </SettingsSection>

      <SettingsSection icon={Tag} title="Categories" description="Manage product categories.">

        {categories.map((category, index) => (
          <div key={index} style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: spacing.md,
            backgroundColor: colors.background,
            borderRadius: borderRadius.sm,
            marginBottom: spacing.xs,
          }}>
            {editingCategory && editingCategory.name === category.name ? (
              <>
                <EmojiPickerPopover value={editCategoryEmoji} onChange={setEditCategoryEmoji} />
                <input
                  type="text"
                  value={editCategoryValue}
                  onChange={(e) => setEditCategoryValue(e.target.value)}
                  onKeyPress={(e) => {
                    if (e.key === 'Enter') saveEditCategory();
                    if (e.key === 'Escape') cancelEditCategory();
                  }}
                  autoFocus
                  style={{
                    flex: 1,
                    padding: spacing.sm,
                    borderRadius: borderRadius.sm,
                    border: `2px solid ${colors.primary}`,
                    fontSize: '16px',
                    backgroundColor: colors.card,
                    color: colors.textPrimary,
                    marginRight: spacing.sm,
                  }}
                />
                <div style={{ display: 'flex', gap: spacing.xs }}>
                  <button
                    onClick={saveEditCategory}
                    aria-label="Save"
                    style={{
                      background: colors.primary,
                      border: 'none',
                      fontSize: '14px',
                      color: colors.onPrimary,
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      padding: `${spacing.xs} ${spacing.sm}`,
                      borderRadius: borderRadius.sm,
                    }}
                  >
                    <Check size={16} aria-hidden="true" />
                  </button>
                  <button
                    onClick={cancelEditCategory}
                    aria-label="Cancel"
                    style={{
                      background: colors.border,
                      border: 'none',
                      fontSize: '14px',
                      color: colors.textPrimary,
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      padding: `${spacing.xs} ${spacing.sm}`,
                      borderRadius: borderRadius.sm,
                    }}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <span style={{ marginRight: spacing.sm, display: 'inline-flex', color: colors.textSecondary }}><Glyph emoji={category.emoji} size={20} /></span>
                <span translate="no" style={{ flex: 1, fontSize: '16px', color: colors.textPrimary }}>{category.name}</span>
                <span style={{ fontSize: '13px', color: colors.textSecondary, marginRight: spacing.md, fontVariantNumeric: 'tabular-nums' }}>
                  {categoryCounts[category.name] ? (categoryCounts[category.name] === 1 ? `${categoryCounts[category.name]} item` : `${categoryCounts[category.name]} items`) : "empty"}
                </span>
                <div style={{ display: 'flex', gap: spacing.xs }}>
                  <button
                    onClick={() => startEditCategory(category)}
                    style={{
                      background: 'none',
                      border: 'none',
                      fontSize: '18px',
                      color: colors.textSecondary,
                      cursor: 'pointer',
                      padding: spacing.xs,
                    }}
                    title="Edit category"
                    aria-label="Edit category"
                  >
                    <Pencil size={16} aria-hidden="true" />
                  </button>
                  {category.user_defined && (
                    <button
                      onClick={() => removeCategory(category)}
                      style={{
                        background: 'none',
                        border: 'none',
                        fontSize: '20px',
                        color: colors.danger,
                        cursor: 'pointer',
                        fontWeight: 'bold',
                        padding: spacing.xs,
                      }}
                      title="Delete category"
                      aria-label="Delete category"
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        ))}

        <div style={{ display: 'flex', gap: spacing.sm, marginTop: spacing.md, alignItems: 'center' }}>
          <EmojiPickerPopover value={newCategoryEmoji} onChange={setNewCategoryEmoji} />
          <input
            type="text"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && addCategory()}
            placeholder="New category name"
            style={{
              flex: 1,
              padding: spacing.md,
              borderRadius: borderRadius.md,
              border: `2px solid ${colors.border}`,
              fontSize: '16px',
              backgroundColor: colors.card,
              color: colors.textPrimary,
            }}
          />
          <button
            onClick={addCategory}
            style={{
              padding: `${spacing.sm} ${spacing.lg}`,
              borderRadius: borderRadius.md,
              border: 'none',
              background: colors.primary,
              color: colors.onPrimary,
              fontWeight: 'bold',
              cursor: 'pointer',
            }}
          >
            + Add
          </button>
        </div>
      </SettingsSection>

      <button
        onClick={savePreferences}
        style={{
          width: '100%',
          padding: spacing.lg,
          borderRadius: borderRadius.lg,
          border: 'none',
          background: colors.primary,
          color: colors.onPrimary,
          fontWeight: 'bold',
          cursor: 'pointer',
          fontSize: '18px',
          boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
          marginBottom: '50px',
        }}
      >
        Save preferences
      </button>
    </>
  );
}
