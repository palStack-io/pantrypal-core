import { useState, useEffect, useCallback, useRef } from 'react';
import { getLocations, getCategories } from '../api';
import { getDefaultLocationNames, getDefaultCategoryNames, getDefaultCategories } from '../defaults';
import type { CategoryOption } from '../types';
import { apiErrorMessage } from '../utils/apiError';

export interface UseLocationsReturn {
  locations: string[];
  /** name -> emoji, straight from the rows the user edits in Settings. */
  locationEmoji: Record<string, string>;
  categoryEmoji: Record<string, string>;
  categories: string[];
  categoryObjects: CategoryOption[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  refreshLocations: () => Promise<void>;
  refreshCategories: () => Promise<void>;
}

export function useLocations(): UseLocationsReturn {
  const [locations, setLocations] = useState<string[]>([]);
  const [locationEmoji, setLocationEmoji] = useState<Record<string, string>>({});
  const [categoryEmoji, setCategoryEmoji] = useState<Record<string, string>>({});
  const [categories, setCategories] = useState<string[]>([]);
  const [categoryObjects, setCategoryObjects] = useState<CategoryOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadLocations = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      try {
        const data = await getLocations();
        if (abortRef.current?.signal.aborted) return;
        const raw = Array.isArray(data) ? data : ((data as any)?.locations ?? []);
        const names = raw.map((l: any) => (typeof l === 'string' ? l : l.name));
        setLocationEmoji(Object.fromEntries(
          raw.filter((l: any) => typeof l !== 'string' && l?.name && l?.emoji).map((l: any) => [l.name, l.emoji]),
        ));
        setLocations([...names].sort((a: string, b: string) => a.localeCompare(b)));
      } catch {
        if (!abortRef.current?.signal.aborted) setLocations(getDefaultLocationNames());
      }
    } catch (err: unknown) {
      if (abortRef.current?.signal.aborted) return;
      const msg = apiErrorMessage(err, "We couldn't load your locations. Try again in a moment.");
      setError(msg);
      setLocations(getDefaultLocationNames());
    } finally {
      if (!abortRef.current?.signal.aborted) setLoading(false);
    }
  }, []);

  const loadCategories = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      try {
        const data = await getCategories();
        if (abortRef.current?.signal.aborted) return;
        if (Array.isArray(data) && data.length > 0) {
          const objs: CategoryOption[] = data.map((c: any) =>
            typeof c === 'string'
              ? { name: c, emoji: '📦' }
              : { id: c.id, name: c.name, emoji: c.emoji ?? '📦', user_defined: c.user_defined ?? false }
          );
          const sorted = [...objs].sort((a, b) => a.name.localeCompare(b.name));
          setCategoryObjects(sorted);
          setCategoryEmoji(Object.fromEntries(sorted.filter((c: any) => c?.name && c?.emoji).map((c: any) => [c.name, c.emoji])));
          setCategories(sorted.map(c => c.name));
        } else {
          const defaults = getDefaultCategories();
          setCategoryObjects(defaults);
          setCategories(defaults.map(c => c.name));
        }
      } catch {
        if (!abortRef.current?.signal.aborted) {
          setCategories(getDefaultCategoryNames());
          setCategoryObjects(getDefaultCategories());
        }
      }
    } catch (err: unknown) {
      if (abortRef.current?.signal.aborted) return;
      const msg = apiErrorMessage(err, "We couldn't load your categories. Try again in a moment.");
      setError(msg);
      setCategories(getDefaultCategoryNames());
      setCategoryObjects(getDefaultCategories());
    } finally {
      if (!abortRef.current?.signal.aborted) setLoading(false);
    }
  }, []);

  const loadAll = useCallback(async () => {
    await Promise.all([loadLocations(), loadCategories()]);
  }, [loadLocations, loadCategories]);

  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;
    loadAll();
    return () => controller.abort();
  }, [loadAll]);

  return { locations, categories, categoryObjects, locationEmoji, categoryEmoji, loading, error, refresh: loadAll, refreshLocations: loadLocations, refreshCategories: loadCategories };
}

export default useLocations;
