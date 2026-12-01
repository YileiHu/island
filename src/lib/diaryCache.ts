/**
 * In-memory cache for the diary archive. The archive view is unmounted when
 * the user leaves it, so the cache lives at module scope instead of component
 * state. It only lives as long as the renderer; private vaults clear it when
 * locked (see vaultLock.tsx).
 */
import type { DiaryListResult } from "../shared/models";
import { normalizePath } from "./paths";

export interface DiaryArchiveViewState {
  /** Effective month filter at the time of leaving: "all" or YYYY-MM. */
  month: string;
  /** Scroll offset of the archive pane when the year was left. */
  scrollTop: number;
}

export interface DiaryArchiveCacheEntry {
  result: DiaryListResult;
  /** Interaction state, filled when the year is left or revalidated. */
  view: Partial<DiaryArchiveViewState>;
}

/** Keep the cache bounded; a personal diary has only a handful of years. */
const MAX_YEARS = 8;

const cache = new Map<string, DiaryArchiveCacheEntry>();
const yearsByVault = new Map<string, number[]>();

function vaultKey(vaultPath: string): string {
  return normalizePath(vaultPath);
}

function entryKey(vaultPath: string, year: number): string {
  return `${vaultKey(vaultPath)}\0${year}`;
}

export function readDiaryArchive(vaultPath: string, year: number): DiaryArchiveCacheEntry | null {
  return cache.get(entryKey(vaultPath, year)) ?? null;
}

/** Last known year list for a vault; used before the first read of this mount. */
export function readDiaryArchiveYears(vaultPath: string): number[] | null {
  return yearsByVault.get(vaultKey(vaultPath)) ?? null;
}

export function writeDiaryArchive(
  vaultPath: string,
  year: number,
  result: DiaryListResult,
): void {
  const key = entryKey(vaultPath, year);
  const previous = cache.get(key);
  // Refresh the LRU position without dropping the remembered month / scroll.
  cache.delete(key);
  cache.set(key, { result, view: previous?.view ?? {} });
  yearsByVault.set(vaultKey(vaultPath), result.years);
  while (cache.size > MAX_YEARS) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export function writeDiaryArchiveView(
  vaultPath: string,
  year: number,
  view: DiaryArchiveViewState,
): void {
  const entry = cache.get(entryKey(vaultPath, year));
  if (!entry) return;
  entry.view = view;
}

export function clearDiaryArchiveCache(vaultPath?: string): void {
  if (!vaultPath) {
    cache.clear();
    yearsByVault.clear();
    return;
  }
  const vault = vaultKey(vaultPath);
  const prefix = `${vault}\0`;
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
  yearsByVault.delete(vault);
}

/** The diary setting only points at one vault; drop any other vault's data. */
export function retainDiaryArchiveCache(vaultPath: string): void {
  const vault = vaultKey(vaultPath);
  const prefix = `${vault}\0`;
  for (const key of cache.keys()) {
    if (!key.startsWith(prefix)) cache.delete(key);
  }
  for (const key of yearsByVault.keys()) {
    if (key !== vault) yearsByVault.delete(key);
  }
}
