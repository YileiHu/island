import { useCallback, useEffect, useRef, useState } from "react";

export interface CachedQueryEntry<T> {
  value: T;
  /** Source revision the value was read at; a different stamp triggers a quiet refresh. */
  stamp: string;
}

export interface CachedQueryStore<T> {
  entries: Map<string, CachedQueryEntry<T>>;
  /**
   * Last resolved value per scope. Kept even after its page entry is evicted so
   * a remount or a new filter key never blanks the list while it revalidates.
   */
  scopes: Map<string, T>;
  limit: number;
}

export function createQueryCache<T>(limit: number): CachedQueryStore<T> {
  return { entries: new Map(), scopes: new Map(), limit };
}

export function cacheQuery<T>(store: CachedQueryStore<T>, key: string, scope: string, value: T, stamp: string) {
  store.entries.delete(key);
  store.entries.set(key, { value, stamp });
  store.scopes.set(scope, value);
  while (store.entries.size > store.limit) {
    const first = store.entries.keys().next().value;
    if (first === undefined) break;
    store.entries.delete(first);
  }
}

interface Options<T> {
  store: CachedQueryStore<T>;
  /** Full query identity. A cache hit renders synchronously. */
  key: string;
  /** Queries sharing a scope keep the last result visible while a new key loads. */
  scope: string;
  /** Revision stamp; a cached entry with another stamp stays visible and revalidates. */
  stamp: string;
  enabled?: boolean;
  delay?: number;
  load: () => Promise<T>;
}

export interface CachedQueryResult<T> {
  value: T | undefined;
  loading: boolean;
  refreshing: boolean;
  failed: boolean;
  retry: () => void;
}

/**
 * Stale-while-revalidate query for lists: a cache hit renders immediately, a new
 * key in the same scope keeps the previous value on screen until the response
 * arrives, and only a scope's very first load shows a skeleton.
 */
export function useCachedQuery<T>({
  store, key, scope, stamp, enabled = true, delay = 0, load,
}: Options<T>): CachedQueryResult<T> {
  const [, bump] = useState(0);
  const [failedKey, setFailedKey] = useState<string>();
  const [attempt, retry] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  const cached = store.entries.get(key);
  const value = cached?.value ?? store.scopes.get(scope);
  const failed = failedKey === key;
  const loading = enabled && value === undefined && !failed;
  const refreshing = enabled && (!cached || cached.stamp !== stamp);

  useEffect(() => {
    if (!enabled) return;
    setFailedKey(undefined);
    if (cached && cached.stamp === stamp) return;
    let stale = false;
    const timer = setTimeout(() => {
      void loadRef.current().then(next => {
        if (stale) return;
        cacheQuery(store, key, scope, next, stamp);
        bump(v => v + 1);
      }).catch(() => { if (!stale) setFailedKey(key); });
    }, delay);
    return () => { stale = true; clearTimeout(timer); };
  }, [store, key, scope, stamp, enabled, delay, attempt, !!cached]);

  const retryNow = useCallback(() => {
    setFailedKey(undefined);
    retry(n => n + 1);
  }, []);
  return { value, loading, refreshing, failed, retry: retryNow };
}
