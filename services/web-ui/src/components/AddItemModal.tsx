import { useState, useRef, useCallback, useEffect, useId } from 'react';
import { DialogLayer } from './ui/DialogLayer';
import { getColors } from '../colors';
import { validateItem } from '../utils/validators';
import { getEmojiForCategory } from '../defaults';
import { useTheme } from '../context/ThemeContext';
import { useToast } from './Toast';
import { getItems, getItemStats, getPictureKey } from '../api';
import { apiErrorMessage } from '../utils/apiError';
import type { Item, CategoryOption, DateKind } from '../types';
import Select from './Select';
import ChipPicker from './items/ChipPicker';
import ExpiryField from './items/ExpiryField';
import DateEstimateHint from './items/DateEstimateHint';
import PriceEstimateHint from './items/PriceEstimateHint';
import DateKindPicker from './items/DateKindPicker';
import Glyph from './ui/Glyph';
import { AsideNote, ItemPreview, KitField, KitHead, LocationTiles, MoreToggle, QtyStepper, kitVars } from './items/ItemFormKit';

interface FormData {
  name: string;
  barcode: string;
  brand: string;
  quantity: number;
  unit: string;
  package_quantity: string;
  package_unit: string;
  location: string;
  category: string;
  expiry_date: string;
  notes: string;
}

interface AddItemModalProps {
  onClose: () => void;
  onAdd: (data: Partial<Item>) => Promise<Item>;
  locations: string[];
  categories: string[];
  categoryObjects?: CategoryOption[];
  /** Called with the newly created item when "Generate QR label" was checked. */
  onQRRequest?: (item: Item) => void;
  /** Adding a location/category inline; omit to hide those affordances. */
  onCreateLocation?: (name: string) => void;
  onCreateCategory?: (name: string) => void;
  /** The person's AI switch: off hides "Read it with AI" (research wave 4, 5f part C). */
}

const unitOptions = ['', 'count', 'dozen', 'oz', 'lb', 'g', 'kg', 'ml', 'l', 'cup'];
const EMPTY: FormData = { name: '', barcode: '', brand: '', quantity: 1, unit: '', package_quantity: '', package_unit: '', location: '', category: '', expiry_date: '', notes: '' };

/**
 * Add to pantry (form-kit wave, 2026-11-18). Left: the card this item will be, drawn as you type. Right: what it is,
 * where it lives (tiles), how many and what kind, the use-by date with its helpers, then everything rare under
 * "More options". One filled button; "Add another after" keeps the dialog open with the same place picked.
 */
export function AddItemModal({ onClose, onAdd, locations, categories, categoryObjects, onQRRequest, onCreateLocation, onCreateCategory }: AddItemModalProps) {
  const { isDark, highContrast } = useTheme();
  const fid = useId();
  const colors = getColors(isDark, highContrast);
  const toast = useToast();
  const [formData, setFormData] = useState<FormData>(EMPTY);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [generateQR, setGenerateQR] = useState(false);
  const [addAnother, setAddAnother] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<Item[]>([]);
  // Research wave 4 (5f): where the date came from (a FoodKeeper "about" the person chose, or typed) and its kind.
  const [estimateId, setEstimateId] = useState<number | null>(null);
  const [dateKind, setDateKind] = useState<DateKind | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The preview's picture follows the name, and places come most used first.
  const [pictureKey, setPictureKey] = useState<string | null>(null);
  const [rankedPlaces, setRankedPlaces] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    getItemStats().then(s => { if (live) setRankedPlaces([...(s.locations ?? [])].sort((a, b) => b.count - a.count).map(l => l.name)); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const pictureName = formData.name.trim();
  // The save sends foodkeeper_id only with a date (see handleSubmit); match that so the picture does not change on save.
  const pictureFk = formData.expiry_date ? estimateId : null;
  useEffect(() => {
    if (pictureName.length < 2) { setPictureKey(null); return; }
    const ctl = new AbortController();
    const timer = setTimeout(() => { getPictureKey(pictureName, pictureFk, ctl.signal).then(setPictureKey).catch(() => {}); }, 300);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [pictureName, pictureFk]);
  const nameRef = useRef<HTMLInputElement>(null);

  const catOptions = categoryObjects ?? categories.map(c => ({ name: c, emoji: '📦' }));
  const set = <K extends keyof FormData>(key: K, value: FormData[K]) => setFormData(prev => ({ ...prev, [key]: value }));

  const handleNameSearch = useCallback((text: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (text.trim().length < 2) { setSuggestions([]); return; }
    debounceRef.current = setTimeout(async () => {
      try {
        const result = await getItems(null, text.trim(), 6);
        const arr: Item[] = Array.isArray(result) ? result : (result as any).items ?? [];
        setSuggestions(arr);
      } catch {
        setSuggestions([]);
      }
    }, 300);
  }, []);

  const applySuggestion = useCallback((s: Item) => {
    setFormData(prev => ({ ...prev, name: s.name, brand: s.brand || '', category: s.category || '', location: s.location || '' }));
    setSuggestions([]);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { isValid, errors, warnings } = validateItem(formData);
    if (!isValid) {
      setFieldErrors(errors);
      if (errors.barcode || errors.notes) setMoreOpen(true);
      return;
    }
    setFieldErrors({});
    if (warnings.expiry_date) toast.warning(warnings.expiry_date);
    try {
      setSaving(true);
      const payload = {
        ...formData,
        unit: formData.unit || null,
        package_quantity: formData.package_quantity ? parseFloat(formData.package_quantity) : null,
        package_unit: formData.package_unit || null,
        date_kind: formData.expiry_date ? dateKind : null,
        date_source: formData.expiry_date ? (estimateId != null ? 'estimate' : 'typed') : null,
        foodkeeper_id: formData.expiry_date ? estimateId : null,
      };
      const newItem = await onAdd(payload);
      if (generateQR && newItem && onQRRequest) {
        onQRRequest(newItem);
        onClose();
        return;
      }
      toast.success("Added to your pantry.");
      if (addAnother) {
        // Same place, fresh everything else: the usual case is unpacking one bag into one cupboard.
        setFormData({ ...EMPTY, location: formData.location });
        setEstimateId(null);
        setDateKind(null);
        setMoreOpen(false);
        nameRef.current?.focus();
      } else {
        onClose();
      }
    } catch (error) {
      toast.error(apiErrorMessage(error, "We couldn't add that item. Mind trying again?"));
    } finally {
      setSaving(false);
    }
  };

  const extras = [formData.brand.trim(), formData.barcode.trim() && "Barcode", formData.notes.trim() && "Notes", generateQR && "QR label"].filter(Boolean) as string[];

  return (
    <DialogLayer
      onClose={onClose}
      overlayStyle={{ position: 'fixed', inset: 0, background: 'rgba(28,25,23,0.42)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', zIndex: 1000 }}
      style={{ outline: 'none', maxWidth: '100%' }}
    >
      <div className="ik-dialog" style={kitVars(colors, isDark)}>
        <form className="ik-form" onSubmit={handleSubmit} noValidate>
          <aside className="ik-aside" aria-label="Preview">
            <span className="ik-aside-label">Preview</span>
            <ItemPreview name={formData.name} brand={formData.brand} category={formData.category} location={formData.location} quantity={formData.quantity} expiry={formData.expiry_date} isDark={isDark} pictureKey={pictureKey} />
            {estimateId != null && <AsideNote>The use-by date is a starting guess from the USDA food-storage guide. Change it if the packet says otherwise.</AsideNote>}
          </aside>

          <div className="ik-main">
            <KitHead title="Add to pantry" onClose={onClose} />

            <div className="ik-body">
              <KitField label="What is it?" htmlFor={`${fid}-name`} error={fieldErrors.name}>
                <div className="ik-suggest">
                  <input
                    id={`${fid}-name`} ref={nameRef} type="text" className="ik-input ik-hero" autoComplete="off" autoFocus
                    value={formData.name} aria-invalid={!!fieldErrors.name || undefined}
                    onChange={(e) => { set('name', e.target.value); handleNameSearch(e.target.value); }}
                    onBlur={() => setTimeout(() => setSuggestions([]), 150)}
                  />
                  {suggestions.length > 0 && (
                    <div className="ik-suggest-list">
                      {suggestions.map((s, i) => (
                        <button type="button" key={s.id ?? i} className="ik-suggest-item" onMouseDown={(e) => { e.preventDefault(); applySuggestion(s); }}>
                          <span style={{ width: '24px', display: 'flex', justifyContent: 'center', color: 'var(--ik-text2)' }}><Glyph emoji={getEmojiForCategory(s.category ?? '')} size={18} /></span>
                          <span style={{ flex: 1, minWidth: 0 }}>
                            <span className="ik-suggest-name" style={{ display: 'block' }} translate="no">{s.name}</span>
                            <span className="ik-suggest-meta" translate="no">{s.brand ? `${s.brand} · ` : ''}{s.location}</span>
                          </span>
                          <span className="ik-suggest-count">{(s.quantity === 1 ? `×${s.quantity} in pantry` : `×${s.quantity} in pantry`)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </KitField>

              <KitField label="Where does it live?" labelId={`${fid}-where`} error={fieldErrors.location}>
                <LocationTiles labelId={`${fid}-where`} options={locations} ranked={rankedPlaces} limit={4} value={formData.location} onChange={(v) => set('location', v)} onCreate={onCreateLocation} invalid={!!fieldErrors.location} />
              </KitField>

              <div className="ik-row ik-qty-kind">
                <KitField label="How many" htmlFor={`${fid}-qty`} error={fieldErrors.quantity}>
                  <QtyStepper id={`${fid}-qty`} value={formData.quantity} onChange={(n) => set('quantity', n)} invalid={!!fieldErrors.quantity} />
                </KitField>
                <KitField label="Kind of food" error={fieldErrors.category}>
                  <ChipPicker
                    ariaLabel="Kind of food" options={catOptions} value={formData.category} maxChips={0}
                    onChange={(v) => set('category', v)} onCreate={onCreateCategory} createLabel="New category" invalid={!!fieldErrors.category}
                  />
                </KitField>
              </div>

              <div className="ik-when">
                <span className="ik-label">How long you've got</span>
                <ExpiryField
                  value={formData.expiry_date}
                  onChange={(iso) => { set('expiry_date', iso); setEstimateId(null); }}
                  invalid={!!fieldErrors.expiry_date}
                  error={fieldErrors.expiry_date}
                />
                <DateEstimateHint
                  name={formData.name}
                  category={formData.category}
                  location={formData.location}
                  value={formData.expiry_date}
                  fromEstimate={estimateId != null}
                  onUse={(e) => { set('expiry_date', e.expiry_date ?? ''); setEstimateId(e.product.id); }}
                />
                {formData.expiry_date && <DateKindPicker value={dateKind} onChange={setDateKind} />}
                {/* Research wave 5: the price guess for this item, with where it came from */}
                <PriceEstimateHint name={formData.name} category={formData.category} />
              </div>

              <div>
                <MoreToggle open={moreOpen} onToggle={() => setMoreOpen(o => !o)} panelId={`${fid}-more`} summary={extras.length ? extras.join(' · ') : "Brand, barcode, packaging, notes"} />
                {moreOpen && (
                  <div className="ik-more-panel" id={`${fid}-more`}>
                    <div className="ik-row">
                      <KitField label="Brand" htmlFor={`${fid}-brand`}>
                        <input id={`${fid}-brand`} type="text" className="ik-input" value={formData.brand} onChange={(e) => set('brand', e.target.value)} placeholder="Optional" />
                      </KitField>
                      <KitField label="Barcode" htmlFor={`${fid}-barcode`} error={fieldErrors.barcode}>
                        <input id={`${fid}-barcode`} type="text" inputMode="numeric" className="ik-input" value={formData.barcode} aria-invalid={!!fieldErrors.barcode || undefined} onChange={(e) => set('barcode', e.target.value)} />
                      </KitField>
                    </div>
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
                    {onQRRequest && (
                      <label className="ik-check">
                        <input type="checkbox" checked={generateQR} onChange={(e) => setGenerateQR(e.target.checked)} />
                        <span>Generate a QR label after saving</span>
                      </label>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="ik-foot">
              <label className="ik-check">
                <input type="checkbox" checked={addAnother} onChange={(e) => setAddAnother(e.target.checked)} />
                <span>Add another after</span>
              </label>
              <span className="ik-spacer" />
              <button type="button" className="ik-btn" onClick={onClose}>Cancel</button>
              <button type="submit" className="ik-btn ik-primary" disabled={saving}>
                {saving ? "Saving…" : (formData.quantity === 1 ? `Add to pantry` : `Add ${formData.quantity} to pantry`)}
              </button>
            </div>
          </div>
        </form>
      </div>
    </DialogLayer>
  );
}

export default AddItemModal;
