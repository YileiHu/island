import type { DiaryEntrySummary } from "../shared/models";
import { monthGridDays } from "./taskDates";

/** Use the same ink scale on the chronicle, the month and its miniature.
 * A single exceptionally long entry should not flatten the rest of the year. */
export function diaryHeatColor(chars: number | null, maxChars: number): string {
  const ratio = maxChars > 0 ? Math.sqrt((chars ?? 0) / maxChars) : 0;
  const percent = chars === null ? 45 : Math.round(18 + ratio * 74);
  return `color-mix(in srgb, var(--accent) ${percent}%, transparent)`;
}

export interface DiaryDay {
  date: string;
  entry?: DiaryEntrySummary;
  ink?: string;
  starred: boolean;
  future: boolean;
}

export interface DiaryMonth {
  key: string;
  firstWeek: string[];
  days: (DiaryDay | null)[];
  written: number;
  blank: number;
  stars: number;
  chars: number;
}

/** Keep blank days in their weekday slots, including months with no files.
 * Only actual entries carry ink. A previously created empty file is still blank. */
export function diaryMonths(
  year: number,
  entries: DiaryEntrySummary[],
  starred: ReadonlySet<string>,
  today: string,
  weekStart: 0 | 1,
): DiaryMonth[] {
  const byDate = new Map(entries.map(entry => [entry.date, entry]));
  const maximum = Math.max(1, ...entries.map(entry => entry.chars));
  return Array.from({ length: 12 }, (_, index) => {
    const key = `${year}-${String(index + 1).padStart(2, "0")}`;
    const grid = monthGridDays(year, index, weekStart);
    let written = 0, blank = 0, stars = 0, chars = 0;
    const days = grid.map(date => {
      if (!date.startsWith(key)) return null;
      const entry = byDate.get(date);
      const marked = !!entry && starred.has(date);
      const future = !entry && date > today;
      if (entry) {
        written++;
        chars += entry.chars;
        if (marked) stars++;
      } else if (!future) {
        blank++;
      }
      return {
        date, entry, starred: marked, future,
        ink: entry && diaryHeatColor(entry.chars, maximum),
      };
    });
    return { key, days, firstWeek: grid.slice(0, 7), written, blank, stars, chars };
  });
}
