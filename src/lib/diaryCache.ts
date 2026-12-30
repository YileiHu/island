/**
 * In-memory cache for the diary archive. The archive view is unmounted when
 * the user leaves it, so the cache lives at module scope instead of component
 * state. It only lives as long as the renderer; the diary clears it when
 * locked (see vaultLock.tsx).
 */
import type { DiaryListResult } from "../shared/models";
import { startLoad } from "./loadTiming";
import { normalizePath } from "./paths";

/** Keep the cache bounded; a personal diary has only a handful of years. */
const MAX_YEARS = 8;

const cache = new Map<string, DiaryListResult>();
const yearsByVault = new Map<string, number[]>();
const stale = new WeakSet<DiaryListResult>();
interface YearRead {
  promise: Promise<DiaryListResult | null>;
  invalidated: boolean;
}
const pending = new Map<string, YearRead>();

function vaultKey(vaultPath: string): string {
  return normalizePath(vaultPath);
}

function entryKey(vaultPath: string, year: number): string {
  return `${vaultKey(vaultPath)}\0${year}`;
}

export function readDiaryArchive(vaultPath: string, year: number): DiaryListResult | null {
  return cache.get(entryKey(vaultPath, year)) ?? null;
}

/** Last known year list for a vault; used before the first read of this mount. */
export function readDiaryArchiveYears(vaultPath: string): number[] | null {
  return yearsByVault.get(vaultKey(vaultPath)) ?? null;
}

function writeDiaryArchive(
  vaultPath: string,
  year: number,
  result: DiaryListResult,
): void {
  const key = entryKey(vaultPath, year);
  // A refreshed year goes to the back of the eviction queue.
  cache.delete(key);
  cache.set(key, result);
  yearsByVault.set(vaultKey(vaultPath), result.years);
  while (cache.size > MAX_YEARS) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/** The book can start a read before the index mounts. A lock or vault
 * change drops ownership of the request, including its eventual previews. */
export function loadDiaryArchive(vaultPath: string, year: number, refresh = false): Promise<DiaryListResult | null> {
  const key = entryKey(vaultPath, year);
  const running = pending.get(key);
  if (running) {
    if (!running.invalidated) return running.promise;
    // A save overtook the prefetch. Don't start a second scan until the
    // first has finished, and never restart a request dropped by a lock.
    return running.promise.then(result => result && loadDiaryArchive(vaultPath, year));
  }
  const cached = cache.get(key);
  if (!refresh && cached && !stale.has(cached)) return Promise.resolve(cached);

  const finish = startLoad("journal.year");
  const request: YearRead = {
    invalidated: false,
    promise: window.desktop.listDiaryEntries(year).then(result => {
      if (pending.get(key) !== request) return null;
      if (request.invalidated) stale.add(result);
      writeDiaryArchive(vaultPath, year, result);
      return result;
    }).finally(() => {
      finish();
      if (pending.get(key) === request) pending.delete(key);
    }),
  };
  pending.set(key, request);
  return request.promise;
}

/** Local saves suppress watcher echoes. Keep the previous ink visible
 * until the next reader refreshes it, without scanning on each keystroke. */
export function invalidateDiaryArchive(vaultPath: string, year?: number): void {
  const prefix = vaultKey(vaultPath) + "\0";
  const matches = (key: string) => year === undefined ? key.startsWith(prefix) : key === prefix + year;
  for (const [key, result] of cache) {
    if (matches(key)) stale.add(result);
  }
  for (const [key, request] of pending) {
    if (matches(key)) request.invalidated = true;
  }
}

export function clearDiaryArchiveCache(vaultPath?: string): void {
  if (!vaultPath) {
    pending.clear();
    cache.clear();
    yearsByVault.clear();
    return;
  }
  const vault = vaultKey(vaultPath);
  const prefix = `${vault}\0`;
  for (const key of pending.keys()) {
    if (key.startsWith(prefix)) pending.delete(key);
  }
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
  yearsByVault.delete(vault);
}

/** The diary setting only points at one vault; drop any other vault's data. */
export function retainDiaryArchiveCache(vaultPath: string): void {
  const vault = vaultKey(vaultPath);
  const prefix = `${vault}\0`;
  for (const key of pending.keys()) {
    if (!key.startsWith(prefix)) pending.delete(key);
  }
  for (const key of cache.keys()) {
    if (!key.startsWith(prefix)) cache.delete(key);
  }
  for (const key of yearsByVault.keys()) {
    if (key !== vault) yearsByVault.delete(key);
  }
}
