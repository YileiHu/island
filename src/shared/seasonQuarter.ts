/**
 * Seasons are fixed calendar quarters: four per year, three months each. The
 * database keeps `start_date` / `end_date` (so every existing query, backup and
 * snapshot still works), and this module is the only place that decides which
 * quarter a date belongs to and what that quarter's exact range is.
 */

export const SEASON_QUARTERS = [1, 2, 3, 4] as const;
export type SeasonQuarter = (typeof SEASON_QUARTERS)[number];

/** Closing month of each quarter, and that month's last day. */
const QUARTER_END_DAYS = [31, 30, 30, 31] as const;

const pad2 = (value: number) => String(value).padStart(2, "0");

/** 1..4 for a `YYYY-MM-DD` key; a malformed month falls back to Q1. */
export function seasonQuarterOf(dateKey: string): SeasonQuarter {
  const month = Number(dateKey.slice(5, 7));
  if (!Number.isFinite(month) || month < 1 || month > 12) return 1;
  return Math.min(4, Math.max(1, Math.ceil(month / 3))) as SeasonQuarter;
}

/** Calendar year of a `YYYY-MM-DD` key; 0 when it is not a date key. */
export function seasonQuarterYear(dateKey: string): number {
  const year = Number(dateKey.slice(0, 4));
  return Number.isFinite(year) ? year : 0;
}

/** The exact range a season may occupy: Q1 1/1–3/31 … Q4 10/1–12/31. */
export function seasonQuarterRange(
  year: number,
  quarter: SeasonQuarter,
): { startDate: string; endDate: string } {
  return {
    startDate: `${year}-${pad2(quarter * 3 - 2)}-01`,
    endDate: `${year}-${pad2(quarter * 3)}-${QUARTER_END_DAYS[quarter - 1]}`,
  };
}

/** True only for the whole quarter — the single shape a season may be saved as. */
export function isSeasonQuarterRange(startDate: string, endDate: string): boolean {
  const range = seasonQuarterRange(
    seasonQuarterYear(startDate),
    seasonQuarterOf(startDate),
  );
  return range.startDate === startDate && range.endDate === endDate;
}

/** "2026 Q3" — the default season title. */
export function seasonQuarterName(year: number, quarter: SeasonQuarter): string {
  return `${year} Q${quarter}`;
}

/** "Q3" — quarter chip / option prefix. */
export function seasonQuarterCode(quarter: SeasonQuarter): string {
  return `Q${quarter}`;
}
