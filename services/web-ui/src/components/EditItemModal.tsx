import { useToast } from './Toast';
import { apiErrorMessage } from '../utils/apiError';
import { useState, useEffect, useId } from 'react';
import { DialogLayer } from './ui/DialogLayer';
import { PackageOpen, Snowflake } from 'lucide-react';
import { getColors } from '../colors';
import { formatDateForInput } from '../utils/dateUtils';
import { validateItem } from '../utils/validators';
import { useTheme } from '../context/ThemeContext';
import type { Item, CategoryOption, DateKind } from '../types';
import DateKindPicker from './items/DateKindPicker';
import { isEstimated } from './items/dateEstimateText';
import Select from './Select';
import ChipPicker from './items/ChipPicker';
import ExpiryField from './items/ExpiryField';
import LastPrice from './items/LastPrice';
import { useDateAction } from './items/useDateAction';
import ItemPicture from './items/ItemPicture';
import { AsideNote, KitField, KitHead, LocationTiles, MoreToggle, QtyStepper, kitVars } from './items/ItemFormKit';

interface FormData {
  name: string;
  brand: string;
  category: string;
  location: string;
  quantity: number;
  unit: string;
  package_quantity: string;
  package_unit: string;
  expiry_date: string;
  notes: string;
}

interface EditItemModalProps {
  item: Item;
  /** Shared with the card's picture so it moves into the sheet (polish wave 2, M3). */
  onClose: () => void;
  onSave: (id: number | string, data: Partial<Item>) => Promise<unknown>;
  locations: string[];
  categories: string[];
  categoryObjects?: CategoryOption[];
  /** "Opened it" / "Moved to the freezer" saved straight away (research wave 4, 5f): reload the list. */
  onDateChanged?: () => void;
  /** Open at this field: the item page's date and brand rows send the person here (2026-12-08). */
  focus?: 'expiry' | 'brand';
}

const unitOptions = ['', 'count', 'dozen', 'oz', 'lb', 'g', 'kg', 'ml', 'l', 'cup'];

export function EditItemModal({ item, onClose, onSave, locations, categories, categoryObjects, onDateChanged, focus }: EditItemModalProps) {
  const toast = useToast();
  // The picture actions save at once (not with the form), so the sheet shows their result straight away.
  const [shown, setShown] = useState<Item>(item);
  useEffect(() => { setShown(item); }, [item]);
  const { isDark, highContrast } = useTheme();
  const fid = useId();
  const colors = getColors(isDark, highContrast);
  const [formData, setFormData] = useState<FormData>({ name: '', brand: '', category: '', location: '', quantity: 1, unit: '', package_quantity: '', package_unit: '', expiry_date: '', notes: '' });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [dateKind, setDateKind] = useState<DateKind | null>(null);
  const [saving, setSaving] = useState(false);
  const [moreOpen, setMoreOpen] = useState(focus === 'brand');
  const set = <K extends keyof FormData>(key: K, value: FormData[K]) => setFormData(prev => ({ ...prev, [key]: value }));
  const { busy, run: dateAction, inFreezer } = useDateAction(item, () => { onDateChanged?.(); onClose(); });

  useEffect(() => {
    if (item) {
      setFormData({
        name: item.name || '',
        brand: item.brand || '',
        category: item.category || '',
        location: item.location || '',
        quantity: item.quantity || 1,
        unit: item.unit || '',
        package_quantity: item.package_quantity != null ? String(item.package_quantity) : '',
        package_unit: item.package_unit || '',
        expiry_date: formatDateForInput(item.expiry_date),
        notes: item.notes || '',
      });
      setDateKind(item.date_kind ?? null);
      setFieldErrors({});
    }
  }, [item]);

  // Bring the field the item page asked for into view, once.
  useEffect(() => {
    if (!focus) return;
    const raf = requestAnimationFrame(() => {
      const el = focus === 'brand' ? document.getElementById(`${fid}-brand`) : document.querySelector<HTMLElement>('[data-testid="edit-when"] button, [data-testid="edit-when"] input');
      el?.scrollIntoView?.({ block: 'center' });
      el?.focus();
    });
    return () => cancelAnimationFrame(raf);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { isValid, errors } = validateItem(formData);
    if (!isValid) { setFieldErrors(errors); if (errors.notes) setMoreOpen(true); return; }
    setFieldErrors({});
    const dateEdited = formData.expiry_date !== formatDateForInput(item.expiry_date);
    setSaving(true);
    try {
      await onSave(item.id, {
        ...formData,
        date_kind: dateKind,
        ...(dateEdited ? { date_source: formData.expiry_date ? 'typed' : null } : {}),
        unit: formData.unit || null,
        package_quantity: formData.package_quantity ? parseFloat(formData.package_quantity) : null,
        package_unit: formData.package_unit || null,
      });
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error, "That didn't save. Try again in a moment."));
    } finally {
      setSaving(false);
    }
  };

  if (!item) return null;


  // Preserve a stored value that is no longer in the pantry's list -- the old
  // selects injected an extra <option> for exactly this, and without it editing
  // a legacy item would quietly clear the field.
  const locationOptions = formData.location && !locations.includes(formData.location) ? [formData.location, ...locations] : locations;
  const baseCategories = categoryObjects ?? categories.map(c => ({ name: c, emoji: '📦' }));
  const categoryOptions = formData.category && !baseCategories.some(o => o.name === formData.category) ? [{ name: formData.category }, ...baseCategories] : baseCategories;
  const extras = [formData.brand.trim(), formData.notes.trim() && "Notes", (formData.unit || formData.package_quantity) && "Packaging"].filter(Boolean) as string[];

  return (
    <DialogLayer
      onClose={onClose}
      overlayStyle={{ position: 'fixed', inset: 0, background: 'rgba(28,25,23,0.42)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', zIndex: 1000 }}
      style={{ outline: 'none', maxWidth: '100%' }}
    >
      <div className="ik-dialog ik-narrow ik-edit" style={kitVars(colors, isDark)}>
        <form className="ik-form" onSubmit={handleSubmit} noValidate>
          {/* One column for editing (polish wave 2, S5): the live preview card repeated the form beside it, and under 760px
              the whole side column was hidden, so a phone-width edit never showed the picture actions or the last price.
              The picture leads with its own actions; the add sheet keeps its preview, where it shows the card being made. */}
          <div className="ik-main">
            <KitHead title="Edit item" onClose={onClose} />

            <div className="ik-body">
              {/* The item's picture: add your own, or say ours is wrong */}
              <ItemPicture item={shown} onChanged={(it) => { setShown(it); onDateChanged?.(); }} />
              {isEstimated(item) && formData.expiry_date === formatDateForInput(item.expiry_date) && <AsideNote>About: estimated from USDA FoodKeeper. Change it if the package says otherwise.</AsideNote>}
              <KitField label="What is it?" htmlFor={`${fid}-name`} error={fieldErrors.name}>
                <input id={`${fid}-name`} type="text" className="ik-input ik-hero" value={formData.name} aria-invalid={!!fieldErrors.name || undefined} onChange={(e) => set('name', e.target.value)} />
              </KitField>

              {/* Pills with the rest folded, as on Add (2026-12-08): nine tiles took two rows. The saved place always shows. */}
              <KitField label="Where does it live?" labelId={`${fid}-where`} error={fieldErrors.location}>
                <LocationTiles labelId={`${fid}-where`} options={locationOptions} limit={4} value={formData.location} onChange={(v) => set('location', v)} invalid={!!fieldErrors.location} />
              </KitField>

              <div className="ik-row ik-qty-kind">
                <KitField label="How many" htmlFor={`${fid}-qty`} error={fieldErrors.quantity}>
                  <QtyStepper id={`${fid}-qty`} value={formData.quantity} onChange={(n) => set('quantity', n)} invalid={!!fieldErrors.quantity} />
                </KitField>
                <KitField label="Kind of food" error={fieldErrors.category}>
                  <ChipPicker ariaLabel="Kind of food" options={categoryOptions} value={formData.category} maxChips={0} onChange={(v) => set('category', v)} invalid={!!fieldErrors.category} />
                </KitField>
              </div>

              <div className="ik-when" data-testid="edit-when">
                <span className="ik-label">How long you've got</span>
                {(!item.opened_on || !inFreezer || item.undo_action) && (
                  <div data-testid="date-actions" className="ik-actions-row" style={{ margin: '4px 0 8px' }}>
                    {!item.opened_on && <button type="button" className="ik-pill" disabled={busy} onClick={() => dateAction('opened')}><PackageOpen size={16} aria-hidden="true" /> I opened it</button>}
                    {!inFreezer && <button type="button" className="ik-pill" disabled={busy} onClick={() => dateAction('frozen')}><Snowflake size={16} aria-hidden="true" /> Moved to the freezer</button>}
                    {item.undo_action && <button type="button" className="ik-pill ik-ghost" disabled={busy} onClick={() => dateAction('undo-date')}>{(({"frozen": "Undo freezer", "opened": "Undo opened"}) as Record<string, string>)[String(item.undo_action)] ?? ''}</button>}
                  </div>
                )}
                <ExpiryField
                  value={formData.expiry_date}
                  onChange={(iso) => set('expiry_date', iso)}
                  invalid={!!fieldErrors.expiry_date}
                  error={fieldErrors.expiry_date}
                />
                {formData.expiry_date && <DateKindPicker value={dateKind} onChange={setDateKind} />}
              </div>

              <div>
                <MoreToggle open={moreOpen} onToggle={() => setMoreOpen(o => !o)} panelId={`${fid}-more`} summary={extras.length ? extras.join(' · ') : "Brand, packaging, notes"} />
                {moreOpen && (
                  <div className="ik-more-panel" id={`${fid}-more`}>
                    <KitField label="Brand" htmlFor={`${fid}-brand`}>
                      <input id={`${fid}-brand`} type="text" className="ik-input" value={formData.brand} onChange={(e) => set('brand', e.target.value)} placeholder="Optional" />
                    </KitField>
                    <div className="ik-row3">
                      <KitField label="Item unit" htmlFor={`${fid}-unit`}>
                        <Select id={`${fid}-unit`} value={formData.unit} onChange={(e) => set('unit', e.target.value)}>
                          {unitOptions.map(unit => <option key={unit || 'none'} value={unit}>{unit || "None"}</option>)}
                        </Select>
                      </KitField>
                      <KitField label="Package qty" htmlFor={`${fid}-packageqty`}>
                        <input id={`${fid}-packageqty`} type="number" step="0.01" min="0" className="ik-input" value={formData.package_quantity} onChange={(e) => set('package_quantity', e.target.value)} />
                      </KitField>
                      <KitField label="Package unit" htmlFor={`${fid}-packageunit`}>
                        <Select id={`${fid}-packageunit`} value={formData.package_unit} onChange={(e) => set('package_unit', e.target.value)}>
                          {unitOptions.map(unit => <option key={unit || 'none'} value={unit}>{unit || "None"}</option>)}
                        </Select>
                      </KitField>
                    </div>
                    <KitField label="Notes" htmlFor={`${fid}-notes`} error={fieldErrors.notes}>
                      <textarea id={`${fid}-notes`} className="ik-input" rows={3} value={formData.notes} aria-invalid={!!fieldErrors.notes || undefined} onChange={(e) => set('notes', e.target.value)} />
                    </KitField>
                  </div>
                )}
              </div>
              {/* Research wave 4 (5f part B): what you paid last time, after the fields (polish wave 2, S5). */}
              <LastPrice itemId={item.id} />
            </div>

            <div className="ik-foot">
              <span className="ik-spacer" />
              <button type="button" className="ik-btn" onClick={onClose}>Cancel</button>
              <button type="submit" className="ik-btn ik-primary" disabled={saving}>{saving ? "Saving…" : "Save changes"}</button>
            </div>
          </div>
        </form>
      </div>
    </DialogLayer>
  );
}

export default EditItemModal;
