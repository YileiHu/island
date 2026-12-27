import { addDays, dateKey, localDateFromStamp, parseDateKey } from "./dates";
import type { GrowthTask, GrowthTasksPayload } from "../shared/models";

export interface TaskRange {
  /** Inclusive local YYYY-MM-DD. */
  start: string;
  /** Inclusive local YYYY-MM-DD. */
  end: string;
}

/**
 * Effective date window. A task with one date is a one-day task; an inverted
 * pair (start after end) collapses to the earlier deadline so no invalid range
 * ever reaches the list.
 */
export function taskDateRange(
  task: Pick<GrowthTask, "scheduledDate" | "dueDate">,
): TaskRange | null {
  const scheduled = task.scheduledDate;
  const due = task.dueDate;
  if (scheduled && due) {
    return scheduled <= due
      ? { start: scheduled, end: due }
      : { start: due, end: due };
  }
  if (scheduled) return { start: scheduled, end: scheduled };
  if (due) return { start: due, end: due };
  return null;
}

export function isTaskActiveOn(
  task: Pick<GrowthTask, "scheduledDate" | "dueDate">,
  date: string,
): boolean {
  const range = taskDateRange(task);
  return !!range && range.start <= date && date <= range.end;
}

/** The calendar and diary count planned dates and the actual completion day,
 * without counting a completion twice inside its own range. Open items come first.
 * Parse each timestamp once even for a six-week grid. */
export function tasksByDate(tasks: GrowthTasksPayload, days: readonly string[]) {
  const result = new Map(days.map(day => [day, [] as GrowthTask[]]));
  const seen = new Set<number>();
  const add = (task: GrowthTask) => {
    if (seen.has(task.id)) return;
    seen.add(task.id);
    const range = taskDateRange(task);
    const finished = localDateFromStamp(task.completedAt);
    if (range) {
      for (const [day, items] of result) {
        if (day >= range.start && day <= range.end) items.push(task);
      }
    }
    if (finished && (!range || finished < range.start || finished > range.end)) {
      result.get(finished)?.push(task);
    }
  };
  tasks.open.forEach(add);
  tasks.completed.forEach(add);
  return result;
}

export function tasksOnDate(tasks: GrowthTasksPayload, date: string): GrowthTask[] {
  return tasksByDate(tasks, [date]).get(date) ?? [];
}

/** Only a range whose end has passed is overdue; a past start is in progress. */
export function isTaskOverdue(
  task: Pick<GrowthTask, "scheduledDate" | "dueDate">,
  today = dateKey(new Date()),
): boolean {
  const range = taskDateRange(task);
  return !!range && range.end < today;
}

/** Earliest deadline first; newest created first within the same deadline. */
export function compareTasksByDeadline(a: GrowthTask, b: GrowthTask): number {
  const endA = taskDateRange(a)?.end ?? "";
  const endB = taskDateRange(b)?.end ?? "";
  if (endA !== endB) return endA < endB ? -1 : 1;
  return a.createdAt < b.createdAt ? 1 : -1;
}

export interface GrowthTaskBuckets {
  /** Past the end of their range; open tasks only. */
  overdue: GrowthTask[];
  /** Active today (including a multi-day range that spans today). */
  today: GrowthTask[];
  /** Starting within the next seven days. */
  soon: GrowthTask[];
  /** Starting later than that. */
  later: GrowthTask[];
  /** No dates yet. */
  undated: GrowthTask[];
}

/**
 * One pure grouping pass shared by the task view and the overview. The caller
 * passes open tasks only. A task inside its range belongs to today even when it
 * started earlier; overdue is based on the end of the range only.
 */
export function bucketGrowthTasks(
  tasks: GrowthTask[],
  today = dateKey(new Date()),
): GrowthTaskBuckets {
  const soonLimit = dateKey(addDays(parseDateKey(today) ?? new Date(), 7));
  const buckets: GrowthTaskBuckets = {
    overdue: [],
    today: [],
    soon: [],
    later: [],
    undated: [],
  };
  for (const task of tasks) {
    const range = taskDateRange(task);
    if (!range) {
      buckets.undated.push(task);
    } else if (range.end < today) {
      buckets.overdue.push(task);
    } else if (range.start <= today) {
      buckets.today.push(task);
    } else if (range.start <= soonLimit) {
      buckets.soon.push(task);
    } else {
      buckets.later.push(task);
    }
  }
  buckets.overdue.sort(compareTasksByDeadline);
  buckets.today.sort(compareTasksByDeadline);
  buckets.soon.sort(compareTasksByDeadline);
  buckets.later.sort(compareTasksByDeadline);
  buckets.undated.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return buckets;
}

/**
 * Move a task so its range starts on `targetDate`, preserving its inclusive
 * multi-day span. Undated tasks become single-day tasks on `targetDate`.
 */
export function shiftTaskRange(
  task: Pick<GrowthTask, "scheduledDate" | "dueDate">,
  targetDate: string,
): { scheduledDate: string; dueDate: string } {
  const target = parseDateKey(targetDate);
  const range = taskDateRange(task);
  if (!target || !range) {
    return { scheduledDate: targetDate, dueDate: targetDate };
  }
  const from = parseDateKey(range.start);
  const to = parseDateKey(range.end);
  if (!from || !to) {
    return { scheduledDate: targetDate, dueDate: targetDate };
  }
  const span = Math.max(
    0,
    Math.round(
      (Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) -
        Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) /
        86_400_000,
    ),
  );
  return {
    scheduledDate: targetDate,
    dueDate: dateKey(addDays(target, span)),
  };
}

export type CompletedDateBucket = "today" | "yesterday" | "week" | "earlier";

export function completedDateBucket(
  completedAt: string | null,
  today = dateKey(new Date()),
): CompletedDateBucket {
  const day = localDateFromStamp(completedAt);
  if (!day) return "earlier";
  if (day >= today) return "today";
  const base = parseDateKey(today) ?? new Date();
  const yesterday = dateKey(addDays(base, -1));
  if (day === yesterday) return "yesterday";
  const weekFloor = dateKey(addDays(base, -6));
  if (day >= weekFloor) return "week";
  return "earlier";
}

/**
 * Six whole weeks (42 YYYY-MM-DD keys) keep the month grid stable, aligned to
 * `weekStart` (1 = Monday, 0 = Sunday).
 */
export function monthGridDays(year: number, month: number, weekStart: 0 | 1): string[] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() - weekStart + 7) % 7;
  return Array.from({ length: 42 }, (_, index) =>
    dateKey(new Date(year, month, 1 - lead + index)),
  );
}
