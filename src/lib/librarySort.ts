import { useCallback, useMemo, useState } from "react";

export type SortDirection = "asc" | "desc";

export interface SortPreference<T extends string> {
  sort: T;
  ascending: boolean;
}

/**
 * Read a remembered sort choice. Invalid or missing entries fall back to the
 * library default, using the same natural direction as every other library:
 * names A→Z, dates and sizes newest/largest first.
 */
export function readSortPreference<T extends string>(
  key: string,
  options: readonly T[],
  natural: Record<T, SortDirection>,
  fallback: T,
): SortPreference<T> {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (saved && options.includes(saved.sort) && typeof saved.ascending === "boolean") {
      return { sort: saved.sort, ascending: saved.ascending };
    }
  } catch { /* Fall back to the library default. */ }
  return { sort: fallback, ascending: natural[fallback] === "asc" };
}

/**
 * Sort field and direction remembered per library scope (usually library +
 * collection). Changing the field applies its natural direction; re-selecting
 * the active field flips the direction.
 */
export function useSortPreference<T extends string>(
  key: string,
  options: readonly T[],
  natural: Record<T, SortDirection>,
  fallback: T,
) {
  const [saved, setSaved] = useState<{ key: string; value: SortPreference<T> }>();
  const value = useMemo(
    () => (saved?.key === key ? saved.value : readSortPreference(key, options, natural, fallback)),
    [key, options, natural, fallback, saved],
  );
  const commit = useCallback((next: SortPreference<T>) => {
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Keep the in-memory choice. */ }
    setSaved({ key, value: next });
  }, [key]);
  const setSort = useCallback((sort: T) => {
    if (sort === value.sort) return;
    commit({ sort, ascending: natural[sort] === "asc" });
  }, [commit, natural, value.sort]);
  const setDirection = useCallback((ascending: boolean) => {
    if (ascending === value.ascending) return;
    commit({ ...value, ascending });
  }, [commit, value]);
  const toggleSort = useCallback((sort: T) => {
    if (sort === value.sort) setDirection(!value.ascending);
    else setSort(sort);
  }, [setDirection, setSort, value]);
  return { sort: value.sort, ascending: value.ascending, setSort, setDirection, toggleSort };
}
