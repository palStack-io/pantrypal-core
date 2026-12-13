import { useEffect, useState } from 'react';
import { getQuickTips, type QuickTip } from '../../api';
import type { Item } from '../../types';

/** Expiring soon (2026-12-08): one quick line per card, fetched in one call for the items on screen. Off = no call. */
export function useQuickTips(items: Item[], on: boolean): Record<string, QuickTip> {
  const [tips, setTips] = useState<Record<string, QuickTip>>({});
  const key = on ? items.map((i) => `${i.id}:${i.location ?? ''}:${i.expiry_date ?? ''}`).join(',') : '';

  useEffect(() => {
    if (!key) { setTips({}); return; }
    let live = true;
    const ids = key.split(',').map((k) => k.split(':')[0]).filter((id) => /^\d+$/.test(id));
    getQuickTips(ids).then((t) => { if (live) setTips(t); }).catch(() => { if (live) setTips({}); });
    return () => { live = false; };
  }, [key]);

  return tips;
}
