import { useState, useEffect } from 'react';
import { Check, Minus, PackageOpen, Pencil, ShoppingCart, Snowflake } from 'lucide-react';
import { DialogLayer } from '../ui/DialogLayer';
import { getColors } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { getExpiryBadgeText, parseLocalDate } from '../../utils/dateUtils';
import * as format from '../../utils/format';
import { deleteItem } from '../../api';
import { addShoppingItem } from '../../api';
import type { Item } from '../../types';
import { useToast } from '../Toast';
import Select from '../Select';
import ItemPicture from './ItemPicture';
import LastPrice from './LastPrice';
import { KitHead, QtyStepper, kitVars } from './ItemFormKit';
import { useDateAction } from './useDateAction';
import { useTimeWords } from './useTimeWords';

/** Which field "Edit everything" should open at, when a fact row sent the person there. */
export type EditFocus = 'expiry' | 'brand';

interface ItemPageProps {
  item: Item;
  onClose: () => void;
  /** Open the full form (the old Edit item sheet), at a field when a row asked for one. */
  onEditAll: (focus?: EditFocus) => void;
  /** Save one changed field straight away (place, count, kind), as the card's stepper does. */
  onSave: (id: number | string, data: Partial<Item>) => Promise<unknown>;
  /** Reload the list after a date action or "Used it". */
  onChanged: () => void;
  locations: string[];
  categories: string[];
}

/**
 * The item's page (option B, 2026-12-08: "ok go with B"; mock-ups in pantrypal_premium
 * docs/superpowers/specs/assets/2026-12-08-item-page/). Clicking a card used to open a long form; most clicks are to
 * say what happened to the food, so the page leads with that.
 *
 * - The picture with the card's own days tag, then the name and the card's house-voice line.
 * - Three big actions, one filled: Used it (Used one while there are more), I opened it, Moved to the freezer. Used it
 *   on the last one is the check-in answer "used": the item leaves the pantry and counts in "Used in time".
 * - The facts as rows. Place, count and kind change in place and save at once; the date and the brand open the form.
 * - "Edit everything" opens the form; its Cancel or Save comes back here.
 */
export default function ItemPage({ item, onClose, onEditAll, onSave, onChanged, locations, categories }: ItemPageProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const toast = useToast();
  const narrow = useMediaQuery('(max-width: 760px)');
  const [shown, setShown] = useState<Item>(item);
  useEffect(() => { setShown(item); }, [item]);
  const [using, setUsing] = useState(false);
  const { busy, run: dateAction, inFreezer } = useDateAction(item, onChanged);
  const { tone, tag, tagUnit, voiceText, flagged } = useTimeWords(item);

  const qty = item.quantity || 1;
  const save = async (data: Partial<Item>) => {
    try { await onSave(item.id, data); } catch { toast.error("That didn't save. Try again in a moment."); }
  };

  const usedIt = async () => {
    if (using) return;
    setUsing(true);
    try {
      if (qty > 1) {
        await onSave(item.id, { quantity: qty - 1 });
        toast.success((qty - 1 === 1 ? `Took one out. ${qty - 1} left.` : `Took one out. ${qty - 1} left.`));
      } else {
        // The check-in (catch-up Task 6) records "used" for Insights; until then the last one simply leaves the pantry.
        await deleteItem(item.id);
        onChanged();
        onClose();
        toast.success(`${item.name} is marked as used. Nice.`);
      }
    } catch {
      toast.error("That didn't save. Try again in a moment.");
    } finally {
      setUsing(false);
    }
  };

  const toShopping = async () => {
    try {
      await addShoppingItem({ name: item.name, quantity: 1, category: item.category || '' });
      toast.success(`${item.name} is on your shopping list.`);
    } catch {
      toast.error("We couldn't add it to your shopping list. Mind trying again?");
    }
  };

  // Keep a stored value that is no longer in the pantry's lists, or the select would show the wrong one.
  const placeOptions = item.location && !locations.includes(item.location) ? [item.location, ...locations] : locations;
  const kindOptions = item.category && !categories.includes(item.category) ? [item.category, ...categories] : categories;
  const dateLabel = item.date_kind === 'use_by' ? "Use by" : item.date_kind === 'best_before' ? "Best before" : "Date";
  const dateValue = item.expiry_date ? format.date(parseLocalDate(item.expiry_date), { weekday: 'short', month: 'short', day: 'numeric' }) : "No date yet";

  const daysTag = tag ? (
    <span title={getExpiryBadgeText(item.expiry_date)} className="ip-tag"
      style={flagged ? { background: tone.fg, color: isDark ? '#1c1210' : '#ffffff' } : { background: colors.card, color: colors.textPrimary, border: `1px solid ${colors.borderDark}` }}>
      {tag.num && <span className="ip-tag-num">{tag.num}</span>}
      <span className="ip-tag-unit">{tagUnit}</span>
    </span>
  ) : null;

  return (
    <DialogLayer
      onClose={onClose}
      overlayStyle={{ position: 'fixed', inset: 0, background: 'rgba(28,25,23,0.42)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', zIndex: 1000 }}
      style={{ outline: 'none', maxWidth: '100%' }}
    >
      <div className="ik-dialog ip-dialog" data-testid="item-page" style={kitVars(colors, isDark)}>
        <div className="ip-pic">
          <ItemPicture item={shown} onChanged={(it) => { setShown(it); onChanged(); }} height={narrow ? '200px' : 'auto'} overlay={daysTag} />
        </div>

        <div className="ip-words">
          <KitHead title={item.name} onClose={onClose} />
          {voiceText && <p className="ip-voice" style={{ color: tone.fg }}>{voiceText}</p>}

          <div className="ip-acts" data-testid="item-actions">
            <button type="button" className="ip-act ip-act-main" disabled={using} onClick={usedIt}>
              {qty > 1 ? <Minus size={20} aria-hidden="true" /> : <Check size={20} aria-hidden="true" />}
              {qty > 1 ? "Used one" : "Used it"}
            </button>
            {!item.opened_on && (
              <button type="button" className="ip-act" disabled={busy} onClick={() => dateAction('opened')}>
                <PackageOpen size={20} aria-hidden="true" /> I opened it
              </button>
            )}
            {!inFreezer && (
              <button type="button" className="ip-act" disabled={busy} onClick={() => dateAction('frozen')}>
                <Snowflake size={20} aria-hidden="true" /> Moved to the freezer
              </button>
            )}
          </div>
          {item.undo_action && (
            <button type="button" className="ik-pill ik-ghost ip-undo" disabled={busy} onClick={() => dateAction('undo-date')}>{(({"frozen": "Undo freezer", "opened": "Undo opened"}) as Record<string, string>)[String(item.undo_action)] ?? ''}</button>
          )}

          <dl className="ip-facts">
            <div className="ip-fact">
              <dt id={`ip-where-${item.id}`}>Where</dt>
              <dd className="ip-fact-select">
                <Select density="sm" aria-labelledby={`ip-where-${item.id}`} value={item.location || ''} onChange={(e) => save({ location: e.target.value })}>
                  {!item.location && <option value="">Choose one</option>}
                  {placeOptions.map(l => <option key={l} value={l}>{l}</option>)}
                </Select>
              </dd>
            </div>
            <div className="ip-fact">
              <dt><label htmlFor={`ip-qty-${item.id}`}>How many</label></dt>
              <dd className="ip-fact-qty"><QtyStepper id={`ip-qty-${item.id}`} value={qty} onChange={(n) => save({ quantity: n })} /></dd>
            </div>
            <div className="ip-fact">
              <dt>{dateLabel}</dt>
              <dd><button type="button" className="ip-val" onClick={() => onEditAll('expiry')} aria-label={`Date ${dateValue}, change it`}>{dateValue}<span aria-hidden="true" className="ip-chev">›</span></button></dd>
            </div>
            <div className="ip-fact">
              <dt id={`ip-kind-${item.id}`}>Kind of food</dt>
              <dd className="ip-fact-select">
                <Select density="sm" aria-labelledby={`ip-kind-${item.id}`} value={item.category || ''} onChange={(e) => save({ category: e.target.value })}>
                  {!item.category && <option value="">Choose one</option>}
                  {kindOptions.map(c => <option key={c} value={c}>{c}</option>)}
                </Select>
              </dd>
            </div>
            <div className="ip-fact">
              <dt>Brand</dt>
              <dd><button type="button" className={item.brand ? 'ip-val' : 'ip-val ip-add'} onClick={() => onEditAll('brand')} aria-label={item.brand ? `Brand ${item.brand}, change it` : "Add a brand"}>{item.brand || "Add"}<span aria-hidden="true" className="ip-chev">›</span></button></dd>
            </div>
          </dl>
          <div className="ip-price"><LastPrice itemId={item.id} /></div>
          {/* Keep it longer tips join here with catch-up Task 6. */}

          <div className="ip-foot">
            <button type="button" className="ik-pill ik-ghost" onClick={toShopping}><ShoppingCart size={16} aria-hidden="true" /> Add to shopping list</button>
            <span className="ik-spacer" />
            <button type="button" className="ik-btn ip-edit" onClick={() => onEditAll()}><Pencil size={16} aria-hidden="true" /> Edit everything</button>
          </div>
        </div>
      </div>
    </DialogLayer>
  );
}
