import fs from "fs";
import path from "path";
import { app } from "electron";
import {
  diaryFileName,
  diaryPreview,
  isDiaryBodyEmpty,
  isDiaryDate,
} from "../src/shared/diary";
import { isPathInside, pathKey } from "./paths";
import { readSidecar, writeSidecar } from "./sidecar";
import {
  isEncryptedFileHeader,
  isPrivateVault,
  isUnlocked,
  readEncryptedText,
  withVaultKey,
  writeEncryptedFile,
} from "./privateVault";
import type {
  DiaryActivityEntry,
  DiaryActivityResult,
  DiaryAdjacentEntry,
  DiaryAdjacentResult,
  DiaryDatesResult,
  DiaryEntrySummary,
  DiaryListResult,
  DiaryMarksResult,
  DiaryMoveResult,
  DiaryNamesResult,
  DiaryOpenResult,
  DiaryTodayResult,
} from "../src/shared/models";

interface VaultIO {
  text: (filePath: string) => Promise<string>;
  writeText: (filePath: string, content: string) => Promise<void>;
}

function assertUnlocked(vaultPath: string): void {
  if (isPrivateVault(vaultPath) && !isUnlocked(vaultPath)) throw new Error("VAULT_LOCKED");
}

/** The diary is a private-only store; plaintext access is never allowed. */
function assertDiaryPrivate(vaultPath: string): void {
  if (!isPrivateVault(vaultPath)) throw new Error("DIARY_VAULT_NOT_PRIVATE");
}

async function withVaultIO<T>(vaultPath: string, fn: (io: VaultIO) => Promise<T>): Promise<T> {
  assertUnlocked(vaultPath);
  if (isPrivateVault(vaultPath)) {
    return withVaultKey(vaultPath, async (dek) => fn({
      text: (filePath) => readEncryptedText(filePath, dek),
      writeText: async (filePath, content) => {
        await writeEncryptedFile(filePath, dek, content);
      },
    }));
  }
  return fn({
    text: (filePath) => fs.promises.readFile(filePath, "utf-8"),
    writeText: async (filePath, content) => {
      await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
      await fs.promises.writeFile(filePath, content, "utf-8");
    },
  });
}

function diaryFilePath(vaultPath: string, date: string): string {
  const yearDir = path.join(vaultPath, date.slice(0, 4));
  if (!isPathInside(vaultPath, yearDir)) throw new Error("DIARY_PATH_INVALID");
  return path.join(yearDir, diaryFileName(date));
}

function dateFromFileName(filePath: string): string | null {
  const name = path.basename(filePath).replace(/\.md$/i, "");
  return isDiaryDate(name) ? name : null;
}

type DiaryActivityYear = Record<string, number>;
type DiaryActivityFile = Record<string, Record<string, DiaryActivityYear>>;

let diaryActivityCache: DiaryActivityFile | null = null;

function diaryActivityPath(): string {
  return path.join(app.getPath("userData"), "diary-activity.json");
}

function loadDiaryActivity(): DiaryActivityFile {
  if (diaryActivityCache) return diaryActivityCache;
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(diaryActivityPath(), "utf-8"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      diaryActivityCache = parsed as DiaryActivityFile;
      return diaryActivityCache;
    }
  } catch {
    // Missing or malformed cache: start empty.
  }
  diaryActivityCache = {};
  return diaryActivityCache;
}

function saveDiaryActivity(): void {
  if (!diaryActivityCache) return;
  try {
    fs.writeFileSync(diaryActivityPath(), JSON.stringify(diaryActivityCache), "utf-8");
  } catch {
    // A failed metadata cache write must not fail the diary read.
  }
}

/** Persist date + body length only; previews and bodies never enter this cache. */
function recordDiaryActivity(
  vaultPath: string,
  year: number,
  entries: DiaryEntrySummary[],
): void {
  const cache = loadDiaryActivity();
  const key = pathKey(vaultPath);
  const yearMap: DiaryActivityYear = {};
  for (const entry of entries) yearMap[entry.date] = entry.chars;
  cache[key] = { ...(cache[key] ?? {}), [String(year)]: yearMap };
  saveDiaryActivity();
}

/**
 * Metadata for the locked-year heatmap. Uses the last unlocked activity index
 * when present; otherwise lists file names only. It never reads or decrypts a
 * diary body, so it is safe to call while a private vault is locked.
 */
export function getDiaryActivity(vaultPath: string, year: number): DiaryActivityResult {
  assertDiaryPrivate(vaultPath);
  const safeYear = Number(year);
  if (!Number.isInteger(safeYear) || safeYear < 1970 || safeYear > 2200) {
    throw new Error("DIARY_YEAR_INVALID");
  }
  const cached = loadDiaryActivity()[pathKey(vaultPath)]?.[String(safeYear)];
  if (cached && typeof cached === "object" && !Array.isArray(cached)) {
    const entries = Object.entries(cached)
      .filter(([date, chars]) =>
        isDiaryDate(date)
        && typeof chars === "number"
        && Number.isFinite(chars)
        && chars > 0,
      )
      .map(([date, chars]) => ({ date, chars }))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    return { year: safeYear, entries };
  }
  const entries: DiaryActivityEntry[] = [];
  const dir = path.join(vaultPath, String(safeYear));
  if (isPathInside(vaultPath, dir)) {
    for (const file of listMarkdownFiles(dir)) {
      const date = dateFromFileName(file);
      if (!date) continue;
      try {
        const stat = fs.statSync(file);
        if (!stat.isFile() || stat.size === 0) continue;
      } catch {
        continue;
      }
      entries.push({ date, chars: null });
    }
  }
  entries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return { year: safeYear, entries };
}

/** Re-scanning every year folder is unnecessary within a single archive visit. */
const YEARS_CACHE_TTL_MS = 2000;
/** Enough overlap to hide per-file latency without flooding the disk. */
const LIST_READ_CONCURRENCY = 8;
const yearsCache = new Map<string, { mtimeMs: number; at: number; years: number[] }>();

/**
 * The marker may be missing while the date files are still PVD1 ciphertext
 * (e.g. `.vault-meta` was deleted). Never create a fresh key in that state.
 */
export function looksLikeEncryptedDiary(vaultPath: string): boolean {
  let entries: fs.Dirent[] = [];
  try { entries = fs.readdirSync(vaultPath, { withFileTypes: true }); } catch { return false; }
  const years = entries
    .filter((entry) => entry.isDirectory() && /^\d{4}$/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  let sampled = 0;
  for (const year of years) {
    for (const file of listMarkdownFiles(path.join(vaultPath, year))) {
      if (!dateFromFileName(file)) continue;
      sampled += 1;
      if (isEncryptedFileHeader(file)) return true;
      if (sampled >= 5) return false;
    }
  }
  return false;
}

/** Drop per-vault caches when the diary vault is detached or replaced. */
export function forgetDiaryVaultCache(vaultPath: string): void {
  const key = pathKey(vaultPath);
  yearsCache.delete(key);
  const cache = loadDiaryActivity();
  if (cache[key]) {
    delete cache[key];
    saveDiaryActivity();
  }
}

function listYears(vaultPath: string): number[] {
  let mtimeMs = 0;
  try {
    mtimeMs = fs.statSync(vaultPath).mtimeMs;
  } catch {
    return [];
  }
  const key = pathKey(vaultPath);
  const now = Date.now();
  const cached = yearsCache.get(key);
  // The vault root changes when a year folder is added / removed; the short
  // TTL still covers a folder whose first file is written a moment later.
  if (cached && cached.mtimeMs === mtimeMs && now - cached.at < YEARS_CACHE_TTL_MS) {
    return cached.years;
  }
  let entries: fs.Dirent[] = [];
  try { entries = fs.readdirSync(vaultPath, { withFileTypes: true }); } catch { return []; }
  const years: number[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^\d{4}$/.test(entry.name)) continue;
    const dir = path.join(vaultPath, entry.name);
    try {
      const hasNotes = fs.readdirSync(dir, { withFileTypes: true })
        .some((item) => item.isFile() && item.name.toLowerCase().endsWith(".md"));
      if (hasNotes) years.push(Number(entry.name));
    } catch {
      // Unreadable year folder: skip rather than fail the whole index.
    }
  }
  years.sort((a, b) => b - a);
  yearsCache.set(key, { mtimeMs, at: now, years });
  return years;
}

/** Map with a fixed number of in-flight workers, preserving input order. */
async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Math.min(Math.max(1, limit), items.length);
  await Promise.all(Array.from({ length: workers }, async () => {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index]);
    }
  }));
  return results;
}

function listMarkdownFiles(dir: string, strict = false): string[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".md"))
      .map((entry) => path.join(dir, entry.name));
  } catch (error) {
    if (strict && (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return [];
  }
}

async function parseDiaryFile(
  filePath: string,
  read: (filePath: string) => Promise<string>,
): Promise<DiaryEntrySummary | null> {
  const date = dateFromFileName(filePath);
  if (!date) return null;
  const content = await read(filePath);
  if (isDiaryBodyEmpty(content)) return null;
  let modifiedAt = "";
  try { modifiedAt = (await fs.promises.stat(filePath)).mtime.toISOString(); } catch { /* keep empty */ }
  return {
    path: filePath,
    date,
    title: path.basename(filePath).replace(/\.md$/i, ""),
    preview: diaryPreview(content),
    chars: content.trim().length,
    modifiedAt,
  };
}

function compareEntries(a: DiaryEntrySummary, b: DiaryEntrySummary): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return a.modifiedAt < b.modifiedAt ? 1 : a.modifiedAt > b.modifiedAt ? -1 : 0;
}

export async function readDiaryToday(vaultPath: string, date: string): Promise<DiaryTodayResult> {
  assertDiaryPrivate(vaultPath);
  assertUnlocked(vaultPath);
  if (!isDiaryDate(date)) throw new Error("DIARY_DATE_INVALID");
  const years = listYears(vaultPath);
  const filePath = diaryFilePath(vaultPath, date);
  let exists = false;
  try { exists = fs.statSync(filePath).isFile(); } catch { /* missing */ }
  return { path: exists ? filePath : null, years };
}

export async function listDiaryEntries(vaultPath: string, year: number): Promise<DiaryListResult> {
  assertDiaryPrivate(vaultPath);
  assertUnlocked(vaultPath);
  const years = listYears(vaultPath);
  const entries: DiaryEntrySummary[] = [];
  const dir = path.join(vaultPath, String(year));
  if (isPathInside(vaultPath, dir)) {
    const files = listMarkdownFiles(dir);
    if (files.length > 0) {
      await withVaultIO(vaultPath, async (io) => {
        const parsed = await mapWithConcurrency(files, LIST_READ_CONCURRENCY, async (file) => {
          try {
            return await parseDiaryFile(file, io.text);
          } catch {
            // One unreadable note must not hide the rest of the year.
            return null;
          }
        });
        for (const entry of parsed) {
          if (entry) entries.push(entry);
        }
      });
    }
  }
  entries.sort(compareEntries);
  recordDiaryActivity(vaultPath, year, entries);
  return { year, years, entries };
}

/** Scan only eligible, uncredited days. No diary body leaves the vault reader. */
export async function listDiaryRankDays(
  vaultPath: string,
  years: number[],
  eligible: (date: string) => boolean,
  minimumChars: number,
  lastDay: (date: string) => string,
): Promise<string[]> {
  assertDiaryPrivate(vaultPath);
  assertUnlocked(vaultPath);
  const candidates = years.flatMap((year) => listMarkdownFiles(path.join(vaultPath, String(year)), true))
    .flatMap((file) => {
      const date = dateFromFileName(file);
      return date && eligible(date) ? [{ file, date }] : [];
    });
  if (!candidates.length) return [];
  return withVaultIO(vaultPath, async (io) => {
    const dates = await mapWithConcurrency(candidates, LIST_READ_CONCURRENCY, async ({ file, date }) => {
      const cutoff = new Date(lastDay(date) + "T00:00:00");
      cutoff.setDate(cutoff.getDate() + 1);
      const content = await io.text(file);
      // A backdated file written after the quarter ended cannot earn points.
      if ((await fs.promises.stat(file)).mtimeMs >= cutoff.getTime()) return null;
      return content.trim().length >= minimumChars && !isDiaryBodyEmpty(content) ? date : null;
    });
    return dates.filter((date): date is string => date !== null);
  });
}

const DIARY_MARKS_FILE = "diary-marks.json";

/** Read the starred-date list; invalid or duplicate entries are dropped. */
function readDiaryMarks(vaultPath: string): string[] {
  const raw = readSidecar<{ dates?: unknown }>(
    vaultPath,
    DIARY_MARKS_FILE,
  );
  const dates = Array.isArray(raw?.dates) ? raw.dates : [];
  return [...new Set(
    dates.filter((date): date is string => typeof date === "string" && isDiaryDate(date)),
  )].sort();
}

/** Starred dates are plaintext metadata; the vault must be unlocked to read them. */
export function getDiaryMarks(vaultPath: string): DiaryMarksResult {
  assertDiaryPrivate(vaultPath);
  assertUnlocked(vaultPath);
  return { dates: readDiaryMarks(vaultPath) };
}

export function setDiaryMark(
  vaultPath: string,
  date: string,
  starred: boolean,
): DiaryMarksResult {
  assertDiaryPrivate(vaultPath);
  assertUnlocked(vaultPath);
  if (!isDiaryDate(date)) throw new Error("DIARY_DATE_INVALID");
  const dates = new Set(readDiaryMarks(vaultPath));
  if (starred) dates.add(date);
  else dates.delete(date);
  const sorted = [...dates].sort();
  writeSidecar(vaultPath, DIARY_MARKS_FILE, {
    version: 1,
    dates: sorted,
  });
  return { dates: sorted };
}

const DIARY_NAMES_FILE = "diary-names.json";

/** Read the date → display-name map; invalid entries are dropped. */
function readDiaryNames(vaultPath: string): Record<string, string> {
  const raw = readSidecar<{ names?: unknown }>(
    vaultPath,
    DIARY_NAMES_FILE,
  );
  const source = raw?.names && typeof raw.names === "object" && !Array.isArray(raw.names)
    ? raw.names as Record<string, unknown>
    : {};
  const names: Record<string, string> = {};
  for (const [date, name] of Object.entries(source)) {
    if (!isDiaryDate(date) || typeof name !== "string") continue;
    const trimmed = name.trim();
    if (trimmed) names[date] = trimmed;
  }
  return names;
}

/** Names are plaintext metadata; the vault must be unlocked to read them. */
export function getDiaryNames(vaultPath: string): DiaryNamesResult {
  assertDiaryPrivate(vaultPath);
  assertUnlocked(vaultPath);
  return { names: readDiaryNames(vaultPath) };
}

/**
 * Set or clear (empty name) one diary's display name. Purely visual: the file
 * name, the date and every other diary feature stay untouched.
 */
export function setDiaryName(
  vaultPath: string,
  date: string,
  name: string,
): DiaryNamesResult {
  assertDiaryPrivate(vaultPath);
  assertUnlocked(vaultPath);
  if (!isDiaryDate(date)) throw new Error("DIARY_DATE_INVALID");
  const names = readDiaryNames(vaultPath);
  const trimmed = name.trim();
  if (trimmed) names[date] = trimmed;
  else delete names[date];
  const sorted: Record<string, string> = {};
  for (const key of Object.keys(names).sort()) sorted[key] = names[key];
  writeSidecar(vaultPath, DIARY_NAMES_FILE, {
    version: 1,
    names: sorted,
  });
  return { names: sorted };
}

export interface DiaryOpenInternal extends DiaryOpenResult {
  content: string;
}

export async function openOrCreateDiary(vaultPath: string, date: string): Promise<DiaryOpenInternal> {
  assertDiaryPrivate(vaultPath);
  assertUnlocked(vaultPath);
  if (!isDiaryDate(date)) throw new Error("DIARY_DATE_INVALID");
  const filePath = diaryFilePath(vaultPath, date);
  try {
    if (fs.statSync(filePath).isFile()) return { path: filePath, created: false, content: "" };
  } catch {
    // Missing: fall through and create it.
  }
  const content = "";
  await withVaultIO(vaultPath, async (io) => {
    await io.writeText(filePath, content);
  });
  return { path: filePath, created: true, content };
}

/**
 * Move a diary entry to another date. The date lives in the file name, so this
 * renames across year folders and carries the date-keyed metadata (star,
 * display name, activity index) along. Existing target entries are never
 * overwritten.
 */
export async function moveDiaryEntry(
  vaultPath: string,
  fromDate: string,
  toDate: string,
): Promise<DiaryMoveResult> {
  assertDiaryPrivate(vaultPath);
  assertUnlocked(vaultPath);
  if (!isDiaryDate(fromDate) || !isDiaryDate(toDate)) throw new Error("DIARY_DATE_INVALID");
  if (fromDate === toDate) throw new Error("DIARY_DATE_UNCHANGED");
  const fromPath = diaryFilePath(vaultPath, fromDate);
  const toPath = diaryFilePath(vaultPath, toDate);
  let sourceExists = false;
  try { sourceExists = fs.statSync(fromPath).isFile(); } catch { /* missing */ }
  if (!sourceExists) throw new Error("DIARY_SOURCE_MISSING");
  let targetExists = false;
  try { targetExists = fs.statSync(toPath).isFile(); } catch { /* free */ }
  if (targetExists) throw new Error("DIARY_DATE_TAKEN");

  let content = "";
  await withVaultIO(vaultPath, async (io) => {
    content = await io.text(fromPath);
    await io.writeText(toPath, content);
  });
  try {
    await fs.promises.unlink(fromPath);
  } catch (error) {
    // Never leave two entries behind if the old file cannot be removed.
    try { await fs.promises.unlink(toPath); } catch { /* best effort */ }
    throw error;
  }
  // Moving across years can leave the old year folder empty.
  if (fromDate.slice(0, 4) !== toDate.slice(0, 4)) {
    try { fs.rmdirSync(path.dirname(fromPath)); } catch { /* not empty / missing */ }
  }

  moveDiaryDateMetadata(vaultPath, fromDate, toDate, content.trim().length);
  yearsCache.delete(pathKey(vaultPath));
  return { path: toPath, date: toDate };
}

/** Entries in one year folder, sorted oldest → newest. */
function diaryEntriesInYear(
  vaultPath: string,
  year: number,
): DiaryAdjacentEntry[] {
  const dir = path.join(vaultPath, String(year));
  if (!isPathInside(vaultPath, dir)) return [];
  const entries: DiaryAdjacentEntry[] = [];
  for (const file of listMarkdownFiles(dir)) {
    const date = dateFromFileName(file);
    if (date) entries.push({ path: file, date });
  }
  entries.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return entries;
}

/** The archive hides empty bodies; navigation must skip them too. */
async function firstNonEmptyDiaryEntry(
  vaultPath: string,
  candidates: DiaryAdjacentEntry[],
): Promise<DiaryAdjacentEntry | null> {
  if (candidates.length === 0) return null;
  let found: DiaryAdjacentEntry | null = null;
  await withVaultIO(vaultPath, async (io) => {
    for (const candidate of candidates) {
      try {
        const content = await io.text(candidate.path);
        if (!isDiaryBodyEmpty(content)) {
          found = candidate;
          return;
        }
      } catch {
        // An unreadable/corrupt entry must not block navigation.
      }
    }
  });
  return found;
}

/**
 * Nearest entries before / after a date, skipping dates without a written
 * diary. Crosses year folders in both directions.
 */
export async function getAdjacentDiaryEntries(
  vaultPath: string,
  date: string,
): Promise<DiaryAdjacentResult> {
  assertDiaryPrivate(vaultPath);
  assertUnlocked(vaultPath);
  if (!isDiaryDate(date)) throw new Error("DIARY_DATE_INVALID");
  const year = Number(date.slice(0, 4));
  const years = listYears(vaultPath); // newest → oldest
  const previousYears = years.filter((value) => value <= year);
  const nextYears = years.filter((value) => value >= year).sort((a, b) => a - b);

  let previous: DiaryAdjacentEntry | null = null;
  for (const candidateYear of previousYears) {
    const candidates = diaryEntriesInYear(vaultPath, candidateYear)
      .filter((entry) => candidateYear < year || entry.date < date)
      .reverse();
    previous = await firstNonEmptyDiaryEntry(vaultPath, candidates);
    if (previous) break;
  }

  let next: DiaryAdjacentEntry | null = null;
  for (const candidateYear of nextYears) {
    const candidates = diaryEntriesInYear(vaultPath, candidateYear)
      .filter((entry) => candidateYear > year || entry.date > date);
    next = await firstNonEmptyDiaryEntry(vaultPath, candidates);
    if (next) break;
  }

  return { previous, next };
}

/** Dates that already have a written entry, used to disable the backfill picker. */
export async function listDiaryDates(vaultPath: string): Promise<DiaryDatesResult> {
  assertDiaryPrivate(vaultPath);
  assertUnlocked(vaultPath);
  const dates: string[] = [];
  for (const year of listYears(vaultPath)) {
    const dir = path.join(vaultPath, String(year));
    if (!isPathInside(vaultPath, dir)) continue;
    const files = listMarkdownFiles(dir);
    if (files.length === 0) continue;
    const found = await withVaultIO(vaultPath, async (io) => {
      const results = await mapWithConcurrency(files, LIST_READ_CONCURRENCY, async (file) => {
        const date = dateFromFileName(file);
        if (!date) return null;
        try {
          const content = await io.text(file);
          return isDiaryBodyEmpty(content) ? null : date;
        } catch {
          return null;
        }
      });
      return results.filter((date): date is string => date !== null);
    });
    dates.push(...found);
  }
  dates.sort();
  return { dates };
}

/** Keep the date-keyed sidecars in step with a moved entry. */
function moveDiaryDateMetadata(
  vaultPath: string,
  fromDate: string,
  toDate: string,
  chars: number,
): void {
  const marks = new Set(readDiaryMarks(vaultPath));
  if (marks.delete(fromDate)) {
    marks.add(toDate);
    writeSidecar(vaultPath, DIARY_MARKS_FILE, {
      version: 1,
      dates: [...marks].sort(),
    });
  }

  const names = readDiaryNames(vaultPath);
  if (Object.prototype.hasOwnProperty.call(names, fromDate)) {
    const name = names[fromDate];
    delete names[fromDate];
    names[toDate] = name;
    const sorted: Record<string, string> = {};
    for (const key of Object.keys(names).sort()) sorted[key] = names[key];
    writeSidecar(vaultPath, DIARY_NAMES_FILE, {
      version: 1,
      names: sorted,
    });
  }

  // The locked-state heatmap prefers the activity index when one exists. Only
  // update a year that already has an index; otherwise the file listing is the
  // source of truth, and a one-day index would hide the rest of that year.
  const cache = loadDiaryActivity();
  const vaultCache = cache[pathKey(vaultPath)];
  if (!vaultCache) return;
  const fromYear = String(fromDate.slice(0, 4));
  const toYear = String(toDate.slice(0, 4));
  const fromMap = vaultCache[fromYear];
  if (fromMap && Object.prototype.hasOwnProperty.call(fromMap, fromDate)) {
    delete fromMap[fromDate];
  }
  const toMap = vaultCache[toYear];
  if (toMap && chars > 0) toMap[toDate] = chars;
  saveDiaryActivity();
}
