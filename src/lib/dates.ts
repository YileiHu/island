const pad2 = (n: number) => String(n).padStart(2, "0");

/** Local calendar date key. Never derive this from toISOString (UTC shift). */
export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * SQLite timestamps are UTC. Depending on the writer they look like
 * `YYYY-MM-DD HH:MM:SS` (sqlite `datetime('now')`) or a full ISO string
 * (`new Date().toISOString()` on import). Parse both without appending a second
 * `Z`; the old implementation turned ISO values into NaN.
 */
export function parseSqliteTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const text = value.trim();
  if (!text) return null;
  const hasZone = /(?:z|[+-]\d{2}:?\d{2})$/i.test(text);
  const iso = text.includes("T") ? text : text.replace(" ", "T");
  const ms = Date.parse(hasZone ? iso : `${iso}Z`);
  return Number.isFinite(ms) ? ms : null;
}

/** UTC timestamp → local calendar date (YYYY-MM-DD); empty when invalid. */
export function localDateFromStamp(value: string | null | undefined): string {
  const ms = parseSqliteTime(value);
  return ms === null ? "" : dateKey(new Date(ms));
}

/** UTC timestamp → local `YYYY-MM-DD HH:mm`; empty when invalid. */
export function localDateTimeFromStamp(value: string | null | undefined): string {
  const ms = parseSqliteTime(value);
  if (ms === null) return "";
  const date = new Date(ms);
  return `${dateKey(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function parseDateKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
}

/** `m/d` for a YYYY-MM-DD key, never zero-padded; empty when unparsable. */
export function shortDateKey(key: string): string {
  const date = parseDateKey(key);
  return date ? `${date.getMonth() + 1}/${date.getDate()}` : "";
}

/**
 * Compact range for season headers: `3/1 - 5/31` plus its year, kept apart so
 * the caller can colour the bracket. Month and day are never zero-padded, and
 * a season crossing New Year keeps both years. The separator is a plain hyphen
 * on purpose: the label is drawn in the display face, which has no en dash.
 * Unparsable keys fall back to the raw values.
 */
export function shortDateRange(start: string, end: string): { range: string; year: string } {
  const from = parseDateKey(start);
  const to = parseDateKey(end);
  if (!from || !to) return { range: `${start} - ${end}`, year: "" };
  return {
    range: `${shortDateKey(start)} - ${shortDateKey(end)}`,
    year:
      from.getFullYear() === to.getFullYear()
        ? String(from.getFullYear())
        : `${from.getFullYear()}-${to.getFullYear()}`,
  };
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/**
 * Localized month name for a `YYYY-MM` (or `YYYY-MM-DD`) key. The chronicle
 * and diary both group by month, so the label logic lives here.
 */
export function monthLabel(
  value: string,
  lang: "zh" | "en",
  style: "long" | "short" = "long",
): string {
  const match = /^(\d{4})-(\d{2})/.exec(value);
  if (!match) return value;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, 1);
  return date.toLocaleDateString(lang === "zh" ? "zh-CN" : "en-US", { month: style });
}

export interface MonthGridCell {
  date: Date;
  key: string;
  day: number;
  inMonth: boolean;
}

/**
 * Fixed 6×7 month grid. `month` is 0-based. Keeping all 42 cells gives the
 * calendar a stable height and lets adjacent-month days show their tasks too.
 */
export function buildMonthGrid(year: number, month: number, weekStart: 0 | 1 = 0): MonthGridCell[] {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() - weekStart + 7) % 7;
  const start = addDays(first, -offset);
  return Array.from({ length: 42 }, (_, i) => {
    const date = addDays(start, i);
    return {
      date,
      key: dateKey(date),
      day: date.getDate(),
      inMonth: date.getMonth() === month && date.getFullYear() === year,
    };
  });
}

/**
 * Where `key` sits inside the inclusive `start`..`end` range, as 0..1. Dates
 * before the start clamp to 0 and dates after the end to 1, so a timeline can
 * place a marker without bounds checks. Null when any key is unparsable; a
 * single-day range maps everything to its end.
 */
export function dateRatioInRange(start: string, end: string, key: string): number | null {
  const from = parseDateKey(start);
  const to = parseDateKey(end);
  const at = parseDateKey(key);
  if (!from || !to || !at) return null;
  const dayNumber = (date: Date) =>
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
  const span = dayNumber(to) - dayNumber(from);
  if (span <= 0) return 1;
  return Math.min(1, Math.max(0, (dayNumber(at) - dayNumber(from)) / span));
}

/** Whole days from today to the target local date, DST-safe. */
export function daysUntil(key: string, today = new Date()): number | null {
  const target = parseDateKey(key);
  if (!target) return null;
  const targetUtc = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

/** Inclusive whole-day span between two local YYYY-MM-DD keys; null when invalid. */
export function dateKeySpan(start: string, end: string): number | null {
  const from = parseDateKey(start);
  const to = parseDateKey(end);
  if (!from || !to) return null;
  const fromUtc = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const toUtc = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((toUtc - fromUtc) / 86_400_000) + 1;
}

/**
 * The earlier of two optional YYYY-MM-DD keys. Both year-first keys compare
 * correctly as plain strings, so no Date parsing is needed here.
 */
export function minDateKey(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a <= b ? a : b;
}
