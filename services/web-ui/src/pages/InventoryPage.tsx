import { useDocumentTitle } from '../utils/useDocumentTitle';
import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronRight, ChevronDown, Grid, List, ListPlus, MoreHorizontal, Plus, Minus, PackageOpen } from 'lucide-react';
import ItemCard from '../components/ItemCard';
import FilterPanel from '../components/FilterPanel';
import BulkActions from '../components/BulkActions';
import { InventorySkeleton } from '../components/SkeletonLoader';
import Alert from '../components/Alert';
import EditItemModal from '../components/EditItemModal';
import ItemPage, { type EditFocus } from '../components/items/ItemPage';
import AddItemModal from '../components/AddItemModal';
import TypedListModal from '../components/TypedListModal';
import CheckinPrompt from '../components/CheckinPrompt';
import WeeklySummary from '../components/WeeklySummary';
import { useQuickTips } from '../components/tips/useQuickTips';
import { claimNudge } from '../motion/nudge';
import QRLabelModal from '../components/QRLabelModal';
import { useToast } from '../components/Toast';
import { useDialog } from '../components/DialogProvider';
import { getColors, spacing, borderRadius, getFreshness } from '../colors';
import { useItems } from '../hooks/useItems';
import { useTheme } from '../context/ThemeContext';
import { useLocations } from '../hooks/useLocations';
import { exportItemsCSV, createLocation, createCategory } from '../api';
import { sortByExpiry, getExpiryStatus, formatDate, formatShortDate, getFreshnessState } from '../utils/dateUtils';
import { getEmojiForCategory, getEmojiForLocation } from '../defaults';
import type { Item, User } from '../types';
import Select from '../components/Select';
import EmptyState from '../components/EmptyState';
import Glyph from '../components/ui/Glyph';
import ChoicePopover from '../components/ChoicePopover';
import { FabMenu } from '../vendor/palstack-ui-kit';
import { useStagger } from '../motion/useStagger';
import { crossfade } from '../motion/crossfade';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { listFields, phoneMeta } from './inventory/listView';

interface SidebarFilters {
  filter?: string | null;
  location?: string | null;
  category?: string | null;
  search?: string;
  expiryStatus?: string;
  [key: string]: string | null | undefined;
}

interface InventoryPageProps {
  sidebarFilters?: SidebarFilters;
  currentUser?: User | null;
}

// List-view column keys (i18n keys under field.*, not UI copy).
const VIEW_MODES = ['card', 'list'] as const;

const GROUP_SENTINELS: Record<string, string> = {
  'All Items': "All items", // i18n-ignore: sentinel group keys, rendered via GROUP_SENTINELS
  'No Location': "No location", // i18n-ignore: sentinel group key
  'No Category': "No category", // i18n-ignore: sentinel group key
};

/** Column headings for the list view (Core has no translations). */
const FIELD_LABEL: Record<string, string> = {
  "name": "Name",
  "location": "Location",
  "category": "Category",
  "expiry": "Expiry",
  "quantity": "Quantity",
  "actions": "Actions"
};

export function InventoryPage({ sidebarFilters = {}, currentUser }: InventoryPageProps) {
  const { isDark, highContrast } = useTheme();
  useDocumentTitle("Inventory");
  // Grouping keys are English sentinels (also used for emoji lookup); translate only for display.
  const groupLabel = (g: string) => GROUP_SENTINELS[g] ?? g;
  const colors = getColors(isDark, highContrast);
  const fresh = getFreshness(isDark);
  const toast = useToast();
  const navigate = useNavigate();
  const dialog = useDialog();
  const { items, loading, loaded, error, removeItems, editItem, addItem, page, totalPages, total, goToPage, refresh, updateFilters } = useItems();

  // One calm pulse for the first item that is about to go off, once per session (motion/nudge.ts).
  const [nudgeId, setNudgeId] = useState<Item['id'] | null>(null);
  const nudgeDecided = useRef(false);
  // The empty-pantry state may only appear after a real answer, so the page waits for useItems' first answer.
  // (Watching `loading` flip missed it when the answer came back before React rendered the loading state.)
  const everLoaded = loaded;
  useEffect(() => {
    if (nudgeDecided.current || items.length === 0) return;
    nudgeDecided.current = true;
    const target = items.find((i) => getExpiryStatus(i.expiry_date) === 'critical');
    if (target && claimNudge()) setNudgeId(target.id);
  }, [items]);
  const { locations, categories, categoryObjects, locationEmoji, categoryEmoji, refreshLocations, refreshCategories } = useLocations();
  const handleCreateLocation = async (name: string) => {
    try { await createLocation(name); await refreshLocations(); }
    catch { toast.error(`Could not add the location "${name}"`); }
  };
  const handleCreateCategory = async (name: string) => {
    try { await createCategory(name); await refreshCategories(); }
    catch { toast.error(`Could not add the category "${name}"`); }
  };

  const [filters, setFilters] = useState<SidebarFilters>({ expiryStatus: 'all' });

  // *** FILTERING HAPPENS ON THE SERVER. ***
  // This page used to run `items.filter(...)` over whatever 50 items the
  // current page held, so a search only searched the page you happened to be
  // on and a sidebar location showed a subset of the count on its own badge.
  // Everything below pushes the effective filter set into useItems, which
  // sends it to /api/items; the component renders what comes back.
  const effective = { ...filters, ...sidebarFilters };
  const expiryParam =
    effective.filter === 'expiring' ? 'expiring'
    : effective.filter === 'expired' ? 'expired'
    : (effective.expiryStatus && effective.expiryStatus !== 'all') ? effective.expiryStatus
    : undefined;

  const queryKey = JSON.stringify([effective.search || '', effective.location || '', effective.category || '', expiryParam || '']);
  useEffect(() => {
    updateFilters({
      search: effective.search || undefined,
      location: effective.location || undefined,
      category: effective.category || undefined,
      expiry: expiryParam,
    });
  // Keyed on the serialised filter set: `effective` is a fresh object every
  // render, so depending on it directly would refetch in a loop.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey]);
  const [selectedItems, setSelectedItems] = useState<Set<number | string>>(new Set());
  const [groupBy, setGroupBy] = useState('none');
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<'card' | 'list'>('card');
  // A card opens the item's page (option B, 2026-12-08); "Edit everything" there, or Edit in a menu, opens the form.
  // The page reads its item from the list so a change made in it shows at once.
  // Core: the item page arrives with catch-up Task 4; until then a card opens the edit form.
  // A card opens the item's page; "Edit everything" there, or Edit in a menu, opens the form. The page reads its item
  // from the list so a change made in it shows at once.
  const [openItem, setOpenItem] = useState<Item | null>(null);
  const [editing, setEditing] = useState<{ item: Item; focus?: EditFocus } | null>(null);
  const liveOpen = openItem ? (items.find(i => i.id === openItem.id) ?? openItem) : null;
  // `?add=1` is how /add gets here; consumed at once so a refresh does not reopen the form.
  const [searchParams, setSearchParams] = useSearchParams();
  const [showAddModal, setShowAddModal] = useState(() => searchParams.get('add') === '1');
  useEffect(() => {
    if (searchParams.get('add') === '1') {
      setShowAddModal(true);
      const next = new URLSearchParams(searchParams);
      next.delete('add');
      setSearchParams(next, { replace: true });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
  const [typedListOpen, setTypedListOpen] = useState(false);
  const liveEditing = editing ? (items.find(i => i.id === editing.item.id) ?? editing.item) : null;
  const [qrLabelItem, setQrLabelItem] = useState<Item | null>(null);
  const phone = useMediaQuery('(max-width: 639px)');
  // List view cells: tighter on a phone so name, date, quantity and More fit 390px (polish 2026-11-30).
  const cellPad = phone ? `${spacing.sm} ${spacing.xs}` : spacing.md;
  const [rowMenuItem, setRowMenuItem] = useState<Item | null>(null);

  const handleDeleteItem = (ids: (number | string)[]) => {
    const undo = removeItems(ids);
    const count = ids.length;
    toast.show({ message: (count === 1 ? `Item deleted.` : `${count} items deleted.`), type: 'info', duration: 5500, action: { label: "Undo", onClick: undo } });
  };

  const mergedFilters = effective;
  // Keep it longer: on Expiring soon each card gets the quickest way to save it.
  const quickTips = useQuickTips(items, mergedFilters.filter === 'expiring');
  // Keep it longer (2026-12-08): on Expiring soon each card gets the quickest way to save it.
  const pageTitle = mergedFilters.filter === 'expiring' ? "Expiring soon"
    : mergedFilters.filter === 'expired' ? "Expired"
    : mergedFilters.location ? mergedFilters.location
    : mergedFilters.category ? mergedFilters.category
    : "Inventory";

  // `items` is already the filtered set for this page. Sorting is presentational
  // and stays client-side: soonest-to-expire first within the page.
  const sortedItems = sortByExpiry(items);
  const stagger = useStagger(sortedItems.length > 0);

  const groupedItems: Record<string, Item[]> = groupBy === 'none' ? { 'All Items': sortedItems } : // i18n-ignore: sentinel group key
    sortedItems.reduce<Record<string, Item[]>>((groups, item) => {
      const key = groupBy === 'location' ? (item.location || 'No Location') : // i18n-ignore: sentinel group key
                  groupBy === 'category' ? (item.category || 'No Category') : 'All Items'; // i18n-ignore: sentinel group keys
      if (!groups[key]) groups[key] = [];
      groups[key].push(item);
      return groups;
    }, {});

  const handleFilterChange = (newFilters: Partial<SidebarFilters>) => {
    setFilters(prev => ({ ...prev, ...newFilters }));
  };

  const toggleGroup = (groupKey: string) => {
    setCollapsedGroups(prev => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };

  useEffect(() => {
    if (groupBy !== 'none') {
      setCollapsedGroups(new Set(Object.keys(groupedItems)));
    } else {
      setCollapsedGroups(new Set());
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupBy]);

  useEffect(() => {
    if (filters.search && groupBy !== 'none') {
      const groupsWithMatches = Object.entries(groupedItems)
        .filter(([, grpItems]) => grpItems.length > 0)
        .map(([key]) => key);
      setCollapsedGroups(prev => {
        const next = new Set(prev);
        groupsWithMatches.forEach(key => next.delete(key));
        return next;
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.search, groupedItems, groupBy]);

  const handleSelect = (item: Item) => {
    setSelectedItems(prev => {
      const next = new Set(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  };

  const handleBulkDelete = async () => {
    if (await dialog.confirm((selectedItems.size === 1 ? `${selectedItems.size} item will be permanently removed.` : `${selectedItems.size} items will be permanently removed.`), { title: (selectedItems.size === 1 ? `Delete ${selectedItems.size} item` : `Delete ${selectedItems.size} items`), confirmLabel: "Delete", icon: '🗑️' })) {
      handleDeleteItem(Array.from(selectedItems));
      setSelectedItems(new Set());
    }
  };

  const handleExport = async () => {
    try { await exportItemsCSV(); }
    catch { toast.error("We couldn't export those items. Mind trying again?"); }
  };

  const handleAddToShoppingList = async () => {
    const selectedItemObjects = items.filter(item => selectedItems.has(item.id));
    try {
      await Promise.all(selectedItemObjects.map(item =>
        fetch('/api/shopping-list', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ name: item.name, quantity: 1, category: item.category || '' }) }).then(r => { if (!r.ok) throw new Error(); })
      ));
      toast.success((selectedItems.size === 1 ? `${selectedItems.size} item added to shopping list` : `${selectedItems.size} items added to shopping list`));
      setSelectedItems(new Set());
    } catch {
      toast.error("We couldn't add those items to your shopping list. Mind trying again?");
    }
  };

  // The skeleton only before the first load: a refetch (search, filters) keeps the filter row and its focus.
  if (!everLoaded) return (
    <div style={{ padding: spacing.xl }}>
      <div style={{ marginBottom: spacing.xl }}><h1 style={{ margin: 0, fontSize: '28px', fontWeight: 'bold' }}>{pageTitle}</h1></div>
      <InventorySkeleton count={6} />
    </div>
  );

  return (
    <div style={{ padding: spacing.xl, paddingBottom: selectedItems.size > 0 ? '152px' : 'var(--ui-fab-clearance)' /* room for the floating Add button (palstack-ui-kit) so the last row is never under it */ }}>
      <div style={{ marginBottom: spacing.xl }}><h1 style={{ margin: 0, fontSize: '28px', fontWeight: 'bold' }}>{pageTitle}</h1></div>

      {error && <Alert type="error" message={error} />}

      <WeeklySummary />
      <CheckinPrompt />

      <FilterPanel
        filters={filters}
        onFilterChange={handleFilterChange}
        locations={locations}
        categories={categories}
        expiryStatusValue={mergedFilters.filter === 'expiring' ? 'expiring' : mergedFilters.filter === 'expired' ? 'expired' : undefined}
        expiryStatusDisabled={mergedFilters.filter === 'expiring' || mergedFilters.filter === 'expired'}
        locationValue={mergedFilters.location || ''}
        categoryValue={mergedFilters.category || ''}
        trailing={<>
          {/* No separate "Group by" label (one row, 2026-12-08): the choice says it, and the select keeps its accessible name. */}
          <div style={{ flex: '0 0 150px' }}>
            <Select aria-label="Group items by" value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
              <option value="none">Not grouped</option>
              <option value="location">Group by place</option>
              <option value="category">Group by kind</option>
            </Select>
          </div>
          <div role="group" aria-label="View" style={{ display: 'flex', gap: '2px', padding: '3px', borderRadius: borderRadius.lg, border: `1px solid ${colors.borderDark}`, background: colors.card }}>
            {VIEW_MODES.map((mode) => { const Icon = mode === 'card' ? Grid : List; const label = mode === 'card' ? "Card view" : "List view"; return (
              <button key={mode} type="button" onClick={() => setViewMode(mode)} aria-pressed={viewMode === mode} title={label} aria-label={label}
                style={{ width: '40px', height: '38px', padding: 0, border: 0, borderRadius: borderRadius.md, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: viewMode === mode ? colors.cardHover : 'transparent', color: viewMode === mode ? colors.textPrimary : colors.textSecondary,
                  boxShadow: viewMode === mode ? `inset 0 0 0 1px ${colors.borderDark}` : 'none' }}>
                <Icon size={18} aria-hidden="true" />
              </button>
            ); })}
          </div>
        </>}
      />

      {Object.entries(groupedItems).filter(([, groupItems]) => groupItems.length > 0).map(([group, groupItems]) => {
        const isCollapsed = collapsedGroups.has(group);
        const Icon = isCollapsed ? ChevronRight : ChevronDown;
        return (
          <div key={group} style={{ marginBottom: isCollapsed ? spacing.sm : spacing.xxl }}>
            {groupBy !== 'none' && (
              <button type="button" aria-expanded={!isCollapsed} onClick={() => toggleGroup(group)} style={{ width: '100%', border: 0, font: 'inherit', textAlign: 'left', marginBottom: isCollapsed ? 0 : spacing.lg, display: 'flex', alignItems: 'center', gap: spacing.sm, cursor: 'pointer', userSelect: 'none', padding: spacing.md, borderRadius: borderRadius.md, transition: 'background-color 0.2s var(--ease-out)', backgroundColor: isCollapsed ? colors.background : 'transparent' }}
                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = colors.background}
                onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = isCollapsed ? colors.background : 'transparent'; }}>
                <Icon size={20} color={colors.textSecondary} />
                {groupBy !== 'none' && <Glyph emoji={groupBy === 'category' ? (categoryEmoji[group] ?? getEmojiForCategory(group)) : groupBy === 'location' ? (locationEmoji[group] ?? getEmojiForLocation(group)) : ''} size={18} style={{ color: colors.textSecondary }} />}
                <span style={{ margin: 0, fontSize: '18px', fontWeight: 'bold', color: colors.textSecondary }}><span translate={GROUP_SENTINELS[group] ? undefined : 'no'}>{groupLabel(group)}</span> ({groupItems.length})</span>
              </button>
            )}
            {!isCollapsed && (
              viewMode === 'card' ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(240px, 100%), 1fr))', gap: spacing.lg }} /* four across on a laptop (option A, 2026-12-03) */>
                  {groupItems.map((item, i) => (
                    <ItemCard key={item._key ?? item.id} item={item} hidePlace={groupBy === 'location'} nudge={item.id === nudgeId} isSelected={selectedItems.has(item.id)} onSelect={handleSelect}
                      style={stagger(i)}
                      onOpen={() => crossfade(() => setOpenItem(item))} onEdit={() => crossfade(() => setEditing({ item }))} onDelete={() => handleDeleteItem([item.id])} onQRLabel={(item) => setQrLabelItem(item)} onQuantityChange={(id, qty) => editItem(id, { quantity: qty })} tip={quickTips[String(item.id)]} onChanged={refresh} />
                  ))}
                </div>
              ) : (
                <div style={{ backgroundColor: colors.card, borderRadius: borderRadius.lg, overflowX: 'auto', border: `1px solid ${colors.border}` }}>
                  <table className="pp-inv-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ backgroundColor: colors.background }}>
                        {listFields(phone).map(h => (
                          <th key={h} style={{ padding: cellPad, textAlign: 'left', fontSize: '13px', fontWeight: '600', color: colors.textSecondary, borderBottom: `1px solid ${colors.border}` }}>
                            {h === 'actions' ? <span className="sr-only">{FIELD_LABEL[h]}</span> : FIELD_LABEL[h]}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {groupItems.map(item => {
                        // Same freshness scale as the cards (2026-11-29): fresh dates plain, near or past dates in their tone.
                        const fState = getFreshnessState(item.expiry_date);
                        const fTone = fresh[fState];
                        const fFlagged = fState === 'urgent' || fState === 'soon' || fState === 'expired';
                        const expiryBadge = item.expiry_date ? (phone ? formatShortDate(item.expiry_date) : formatDate(item.expiry_date)) : "N/A";
                        return (
                          <tr key={item.id} onClick={() => handleSelect(item)} style={{ backgroundColor: selectedItems.has(item.id) ? colors.primary + '10' : 'transparent', cursor: 'pointer', transition: 'background 0.2s var(--ease-out)' }}
                            onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = selectedItems.has(item.id) ? colors.primary + '20' : colors.background; }}
                            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = selectedItems.has(item.id) ? colors.primary + '10' : 'transparent'; }}>
                            <td style={{ padding: cellPad, borderBottom: `1px solid ${colors.border}`, color: colors.textPrimary, fontWeight: '500' }}>
                              <span translate="no">{item.name}</span>
                              {/* On a phone place and kind sit under the name instead of in their own columns (polish 2026-11-30). */}
                              {phone && phoneMeta(item) && <div style={{ fontSize: '13px', fontWeight: 400, color: colors.textSecondary, marginTop: '2px' }} translate="no">{phoneMeta(item)}</div>}
                            </td>
                            {!phone && <td style={{ padding: cellPad, borderBottom: `1px solid ${colors.border}`, color: colors.textSecondary }}>{item.location ? <span translate="no">{item.location}</span> : "N/A"}</td>}
                            {!phone && <td style={{ padding: cellPad, borderBottom: `1px solid ${colors.border}`, color: colors.textSecondary }}>{item.category ? <span translate="no">{item.category}</span> : "N/A"}</td>}
                            <td style={{ padding: cellPad, borderBottom: `1px solid ${colors.border}` }}>
                              <span style={fFlagged ? { padding: `${spacing.xs} ${spacing.sm}`, backgroundColor: fTone.bg, color: fTone.fg, borderRadius: borderRadius.sm, fontSize: '12px', fontWeight: '600', fontVariantNumeric: 'tabular-nums' } : { color: colors.textSecondary, fontSize: '14px', fontVariantNumeric: 'tabular-nums' }}>{expiryBadge}</span>
                            </td>
                            {!phone && <td style={{ padding: cellPad, borderBottom: `1px solid ${colors.border}`, textAlign: 'center' }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: spacing.xs }}>
                                <button onClick={(e) => { e.stopPropagation(); editItem(item.id, { quantity: Math.max(1, (item.quantity || 1) - 1) }); }} style={{ background: colors.background, border: `1px solid ${colors.border}`, borderRadius: borderRadius.sm, padding: '4px', cursor: 'pointer', color: colors.textSecondary, display: 'flex', alignItems: 'center', justifyContent: 'center' }} title="Decrease quantity" aria-label="Decrease quantity"><Minus size={14} /></button>
                                <span style={{ color: colors.textPrimary, fontWeight: '600', minWidth: '30px', textAlign: 'center' }}>{item.quantity || 1}</span>
                                <button onClick={(e) => { e.stopPropagation(); editItem(item.id, { quantity: (item.quantity || 1) + 1 }); }} style={{ background: colors.background, border: `1px solid ${colors.border}`, borderRadius: borderRadius.sm, padding: '4px', cursor: 'pointer', color: colors.textSecondary, display: 'flex', alignItems: 'center', justifyContent: 'center' }} title="Increase quantity" aria-label="Increase quantity"><Plus size={14} /></button>
                              </div>
                            </td>}
                            <td style={{ padding: `0 ${spacing.sm}`, borderBottom: `1px solid ${colors.border}`, textAlign: 'right', width: '56px' }}>
                              {/* One More button per row, the same menu as the cards (polish 2026-11-30): "QR Edit Delete" as text on
                                  every row was noisy and put a red Delete beside every item. */}
                              <button type="button" onClick={(e) => { e.stopPropagation(); setRowMenuItem(item); }} aria-label={`More for ${item.name}`} title={`More for ${item.name}`}
                                style={{ width: '44px', height: '44px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 0, borderRadius: borderRadius.md, cursor: 'pointer', color: colors.textSecondary }}>
                                <MoreHorizontal size={18} aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </div>
        );
      })}

      {sortedItems.length === 0 && everLoaded && !loading && !error && !(effective.search || effective.location || effective.category || expiryParam) && (
        // A pantry with nothing in it yet: the default jar (it sways and steams for 5 s, then rests).
        <EmptyState illustration="shelf" title="Ready for your first item" body="Add what you have, one item or a whole typed list, and we'll show you what to use first." />
      )}
      {sortedItems.length === 0 && !loading && (error || effective.search || effective.location || effective.category || expiryParam) && (
        <EmptyState
          icon={expiryParam === 'expiring' ? undefined : PackageOpen}
          illustration={expiryParam === 'expiring' ? 'nothingExpiring' : undefined}
          title="Nothing matches those filters"
          body="Clear a filter above, or add something new to the pantry."
        />
      )}

      {totalPages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xl }}>
          <button onClick={() => goToPage(page - 1)} disabled={page === 0} style={{ minHeight: '44px', padding: `${spacing.sm} ${spacing.md}`, borderRadius: borderRadius.md, border: `1px solid ${colors.border}`, backgroundColor: page === 0 ? colors.border : colors.card, color: page === 0 ? colors.textTertiary : colors.textPrimary, cursor: page === 0 ? 'not-allowed' : 'pointer', fontWeight: '600' }}>← Previous</button>
          <span style={{ fontSize: '14px', color: colors.textSecondary, minWidth: '120px', textAlign: 'center' }}>{(total === 1 ? `Page ${page + 1} of ${totalPages} (${total} item)` : `Page ${page + 1} of ${totalPages} (${total} items)`)}</span>
          <button onClick={() => goToPage(page + 1)} disabled={page >= totalPages - 1} style={{ minHeight: '44px', padding: `${spacing.sm} ${spacing.md}`, borderRadius: borderRadius.md, border: `1px solid ${colors.border}`, backgroundColor: page >= totalPages - 1 ? colors.border : colors.card, color: page >= totalPages - 1 ? colors.textTertiary : colors.textPrimary, cursor: page >= totalPages - 1 ? 'not-allowed' : 'pointer', fontWeight: '600' }}>Next →</button>
        </div>
      )}

      <BulkActions selectedCount={selectedItems.size} onDelete={handleBulkDelete} onExport={handleExport} onClear={() => setSelectedItems(new Set())} onAddToShoppingList={handleAddToShoppingList} />

      {/* One floating button (design pass 2026-12-03, palstack-ui-kit FabMenu): Add item at once, the other ways to
          add behind its toggle. It replaced three floating buttons that covered the grid. Hidden while items are
          selected (the selection bar takes the bottom edge) and on the expiring/expired views. */}
      {selectedItems.size === 0 && !(mergedFilters.filter === 'expiring' || mergedFilters.filter === 'expired') && (
        <div style={{ display: 'contents', ['--ui-accent' as string]: colors.primary, ['--ui-on-accent' as string]: colors.onPrimary, ['--ui-surface' as string]: colors.card, ['--ui-ink' as string]: colors.textPrimary, ['--ui-line' as string]: colors.border }}>
          <FabMenu
            primaryId="tour-add-item"
            primary={{ id: 'add', label: "Add item", icon: <Plus size={18} strokeWidth={2.5} />, onSelect: () => setShowAddModal(true) }}
            actions={[
              { id: 'typed-list', label: "Type a list", icon: <ListPlus size={18} />, onSelect: () => setTypedListOpen(true) },
            ]}
            moreLabel="More ways to add"
          />
        </div>
      )}

      {rowMenuItem && (
        <ChoicePopover
          colors={colors}
          title={rowMenuItem.name}
          onDismiss={() => setRowMenuItem(null)}
          options={[
            { label: `Edit ${rowMenuItem.name}`, onSelect: () => { const it = rowMenuItem; setRowMenuItem(null); setEditing({ item: it }); } },
            ...(rowMenuItem.manually_added ? [{ label: rowMenuItem.qr_label_generated ? `View QR label for ${rowMenuItem.name}` : `Get QR label for ${rowMenuItem.name}`, onSelect: () => { const it = rowMenuItem; setRowMenuItem(null); setQrLabelItem(it); } }] : []),
            { label: `Delete ${rowMenuItem.name}`, onSelect: () => { const id = rowMenuItem.id; setRowMenuItem(null); handleDeleteItem([id]); } },
          ]}
        />
      )}

      {showAddModal && (
        <AddItemModal
          onClose={() => setShowAddModal(false)}
          onAdd={addItem}
          locations={locations}
          categories={categories}
          categoryObjects={categoryObjects}
          onQRRequest={(item) => setQrLabelItem(item)}
          onCreateLocation={handleCreateLocation}
          onCreateCategory={handleCreateCategory}
        />
      )}
      {liveOpen && !editing && (
        <ItemPage item={liveOpen} onClose={() => crossfade(() => setOpenItem(null))} onEditAll={(focus) => crossfade(() => setEditing({ item: liveOpen, focus }))}
          onSave={editItem} onChanged={refresh} locations={locations} categories={categories} />
      )}
      <TypedListModal
        isOpen={typedListOpen}
        onClose={() => setTypedListOpen(false)}
        onSuccess={(added, merged) => {
          setTypedListOpen(false);
          refresh();
          const words = (n: number) => (n === 1 ? `${n} item` : `${n} items`);
          toast.success(merged > 0 ? `Added ${words(added)}, topped up ${words(merged)}` : `Added ${words(added)}`);
        }}
      />
      {editing && liveEditing && <EditItemModal item={liveEditing} focus={editing.focus} onClose={() => crossfade(() => setEditing(null))} onSave={editItem} onDateChanged={refresh} locations={locations} categories={categories} categoryObjects={categoryObjects} />}
      {qrLabelItem && <QRLabelModal item={qrLabelItem} onClose={() => setQrLabelItem(null)} />}
    </div>
  );
}

export default InventoryPage;
