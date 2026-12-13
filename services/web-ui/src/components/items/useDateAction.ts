import { useState } from 'react';
import { changeItemDate, type DateAction } from '../../api';
import { formatDate } from '../../utils/dateUtils';
import { useToast } from '../Toast';
import type { Item } from '../../types';

const REFUSALS = ['not_recommended', 'past_use_by', 'past_date', 'already_opened', 'already_frozen'];

/**
 * "I opened it" / "Moved to the freezer" / undo (research wave 4, 5f): one tap, saved straight away, with Undo in the
 * toast. The server applies the FoodKeeper rules ("Opened it" only brings a date forward; the freezer refuses "not
 * recommended" and a passed use-by date). Shared by the item page and the edit form (2026-12-08).
 *
 * `onSaved` runs after the server answers and before the toast: reload the list, close a form.
 */
export function useDateAction(item: Item, onSaved: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const run = async (action: DateAction) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await changeItemDate(item.id, action);
      const when = r.item.expiry_date ? formatDate(r.item.expiry_date) : '';
      const message = action === 'undo-date' ? "Put back as it was."
        : !r.date_changed ? (action === 'opened' ? "Opened. The date stays as it was." : "In the freezer. The date stays as it was.")
        : action === 'opened' && r.keep_in_fridge ? `Opened. Keep it in the fridge now: good until about ${when}.`
        : action === 'opened' ? `Opened. Now good until about ${when}.` : `In the freezer. Best by about ${when}.`;
      onSaved();
      toast.show({
        message, type: 'success', duration: 7000,
        ...(action !== 'undo-date' ? { action: { label: "Undo", onClick: () => { changeItemDate(item.id, 'undo-date').then(() => { onSaved(); toast.success("Put back as it was."); }).catch(() => toast.error("That did not save. Try again.")); } } } : {}),
      });
    } catch (e: unknown) {
      const code = (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      toast.error(code && REFUSALS.includes(code) ? (({"already_frozen": "This is already in the freezer.", "already_opened": "This is already marked as opened.", "not_recommended": "USDA FoodKeeper does not recommend freezing this, so nothing changed.", "past_date": "This is past its date, so freezing it now would not make it safe. Nothing changed.", "past_use_by": "This is past its use-by date, so freezing it now would not make it safe. Nothing changed."}) as Record<string, string>)[String(code)] ?? '' : "That did not save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const inFreezer = (item.location || '').trim().toLowerCase() === 'freezer';
  return { busy, run, inFreezer };
}
