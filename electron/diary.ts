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
  DiaryEntrySummary,
  DiaryListResult,
  DiaryMarksResult,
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
 * (e.g. `.prism` was deleted). Never create a fresh key in that state.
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

function listMarkdownFiles(dir: string): string[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".md"))
      .map((entry) => path.join(dir, entry.name));
  } catch {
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

const DIARY_MARKS_FILE = "diary-marks.json";

/** Read the starred-date list; invalid or duplicate entries are dropped. */
function readDiaryMarks(vaultPath: string): string[] {
  const raw = readSidecar<{ dates?: unknown }>(
    path.join(vaultPath, ".prism"),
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
  writeSidecar(path.join(vaultPath, ".prism"), DIARY_MARKS_FILE, {
    version: 1,
    dates: sorted,
  });
  return { dates: sorted };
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
