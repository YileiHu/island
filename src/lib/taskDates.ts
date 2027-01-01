import { addDays, dateKey, dateKeySpan, localDateFromStamp, parseDateKey } from "./dates";
import type { GrowthTask, GrowthTasksPayload } from "../shared/models";
import type { AppSettings } from "../shared/settings";

export function defaultTaskDate(preference: AppSettings["task_default_date"], today = dateKey(new Date())) {
  if (preference === "undated") return "";
  if (preference === "tomorrow") return dateKey(addDays(parseDateKey(today) ?? new Date(), 1));
  return today;
}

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
  /** Starting within the configured upcoming window. */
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
  today: string,
  soonDays: number,
): GrowthTaskBuckets {
  const soonLimit = dateKey(addDays(parseDateKey(today) ?? new Date(), soonDays));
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
 * By default the target is the new start. When dragging a calendar strip,
 * keep the grabbed day under the pointer, including across week boundaries.
 */
export function shiftTaskRange(
  task: Pick<GrowthTask, "scheduledDate" | "dueDate">,
  targetDate: string,
  grabbedDate?: string,
): { scheduledDate: string; dueDate: string } {
  const target = parseDateKey(targetDate);
  const range = taskDateRange(task);
  if (!target || !range) {
    return { scheduledDate: targetDate, dueDate: targetDate };
  }
  const span = dateKeySpan(range.start, range.end) ?? 1;
  const offset = grabbedDate && grabbedDate >= range.start && grabbedDate <= range.end
    ? (dateKeySpan(range.start, grabbedDate) ?? 1) - 1
    : 0;
  return {
    scheduledDate: dateKey(addDays(target, -offset)),
    dueDate: dateKey(addDays(target, span - 1 - offset)),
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
 * Whole weeks intersecting the month, aligned to `weekStart` (1 = Monday,
 * 0 = Sunday). Spend the remaining space on task rows, not an extra week.
 */
export function monthGridDays(year: number, month: number, weekStart: 0 | 1): string[] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() - weekStart + 7) % 7;
  const weeks = Math.ceil((lead + new Date(year, month + 1, 0).getDate()) / 7);
  return Array.from({ length: weeks * 7 }, (_, index) =>
    dateKey(new Date(year, month, 1 - lead + index)),
  );
}

interface WeekEntry {
  task: GrowthTask;
  /** Inclusive indices in the month grid, clipped to one week. */
  first: number;
  last: number;
  /** Only a planned multi-day interval carries a strip across columns. */
  range: TaskRange | null;
}

/** Pack whole weekly strips before individual notes. Use the same membership
 * as the day inspector, including a completion outside the planned interval. */
export function layoutTaskWeeks(
  days: readonly string[],
  byDay: ReadonlyMap<string, GrowthTask[]>,
  lanes: number,
) {
  const entries: (WeekEntry & { lane: number })[] = [];
  const hidden = days.map(day => byDay.get(day)?.length ?? 0);
  let previous = new Map<number, number>();

  for (let week = 0; week < days.length; week += 7) {
    const pending: WeekEntry[] = [];
    for (let first = week; first < week + 7; first++) {
      const day = days[first];
      for (const task of byDay.get(day) ?? []) {
        const plan = taskDateRange(task);
        const range = plan && plan.start < plan.end && plan.start <= day && day <= plan.end ? plan : null;
        if (range && first !== week && day !== range.start) continue;
        let last = first;
        while (range && last < week + 6 && days[last + 1] <= range.end) last++;
        pending.push({ task, first, last, range });
      }
    }
    // Open work first. Prefer continuing strips, then earlier and longer ones.
    // A separate completion mark must never inherit its plan's continuation.
    const continues = (item: WeekEntry) => !!item.range && previous.has(item.task.id);
    pending.sort((a, b) =>
      Number(!!a.task.completedAt) - Number(!!b.task.completedAt) ||
      Number(continues(b)) - Number(continues(a)) ||
      Number(!!b.range) - Number(!!a.range) ||
      a.first - b.first || b.last - a.last,
    );
    const next = new Map<number, number>();
    // One bit per weekday. A short note can still fit before a later strip.
    const occupied: number[] = Array(lanes).fill(0);
    for (const item of pending) {
      const { first, last, task, range } = item;
      const mask = ((1 << (last - first + 1)) - 1) << (first - week);
      const preferred = range ? previous.get(task.id) : undefined;
      const lane = preferred !== undefined && !(occupied[preferred] & mask)
        ? preferred : occupied.findIndex(used => !(used & mask));
      if (lane < 0) continue;
      occupied[lane] |= mask;
      entries.push({ ...item, lane });
      for (let index = first; index <= last; index++) hidden[index]--;
      if (range && range.end > days[last]) next.set(task.id, lane);
    }
    previous = next;
  }
  return { entries, hidden };
}
