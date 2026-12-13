import { useCallback, useEffect, useState } from 'react';
import { getShopStores, createShopStore, updateShopStore, deleteShopStore } from '../api';
import type { ShopStore } from '../types';
import { ANY, type StoreChoice } from '../components/shopping/aisleGroups';

const PICK_KEY = 'pp-shop-store';

// The default walk, used until the server answers (and if it cannot): the same keys as inventory's aisles.json.
export const DEFAULT_AISLES = ['produce', 'bakery', 'deli', 'meat', 'dairy', 'breakfast', 'pantry', 'baking', 'snacks',
  'drinks', 'alcohol', 'household', 'personal', 'pet', 'frozen', 'other'];

function readPick(): StoreChoice {
  try {
    const v = localStorage.getItem(PICK_KEY);
    return v && /^\d+$/.test(v) ? Number(v) : ANY;
  } catch { return ANY; }
}

/** The pantry's stores, the default aisle order, and which store this browser is shopping at. */
export function useShopStores() {
  const [stores, setStores] = useState<ShopStore[]>([]);
  const [aisles, setAisles] = useState<string[]>(DEFAULT_AISLES);
  const [pick, setPickState] = useState<StoreChoice>(readPick);
  const [loaded, setLoaded] = useState(false);

  const setPick = useCallback((p: StoreChoice) => {
    setPickState(p);
    try { localStorage.setItem(PICK_KEY, String(p)); } catch { /* private mode: the choice lasts this visit */ }
  }, []);

  useEffect(() => {
    let alive = true;
    getShopStores()
      .then(r => { if (!alive) return; setStores(r.stores); if (r.aisles?.length) setAisles(r.aisles); })
      .catch(() => { /* the list still works, grouped by the default walk */ })
      .finally(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, []);

  // A remembered store that is gone (deleted, or another pantry's) falls back to any store.
  useEffect(() => {
    if (loaded && pick !== ANY && !stores.some(s => s.id === pick)) setPick(ANY);
  }, [loaded, pick, stores, setPick]);

  const add = async (name: string) => {
    const s = await createShopStore(name);
    setStores(prev => [...prev, s]);
    setPick(s.id);
    return s;
  };
  const update = async (id: number, changes: { name?: string; aisle_order?: string[] }) => {
    const s = await updateShopStore(id, changes);
    setStores(prev => prev.map(x => (x.id === id ? s : x)));
    return s;
  };
  const remove = async (id: number) => {
    await deleteShopStore(id);
    setStores(prev => prev.filter(x => x.id !== id));
    if (pick === id) setPick(ANY);
  };

  return { stores, aisles, pick, setPick, add, update, remove, loaded };
}
