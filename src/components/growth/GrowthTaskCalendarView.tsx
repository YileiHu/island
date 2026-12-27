import { useMemo, useRef, useState, type DragEvent } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import Button from "../Button";
import DateCalendar from "../DateCalendar";
import { CalendarPopover } from "../DateField";
import EmptyState from "../EmptyState";
import GrowthTaskQuickAdd from "./GrowthTaskQuickAdd";
import GrowthSectionHeading from "./GrowthSectionHeading";
import { useElementSize } from "../useElementSize";
import { useT } from "../../i18n";
import { addDays, dateKey, dateLabel, parseDateKey, shortDateKey } from "../../lib/dates";
import { seasonTitleStyle } from "../../lib/displayTitle";
import {
  isTaskOverdue,
  monthGridDays,
  shiftTaskRange,
  tasksByDate,
} from "../../lib/taskDates";
import type { GrowthTask } from "../../shared/models";
import type { GrowthTaskDefaults, TaskViewProps } from "./types";
import GrowthTaskRow from "./GrowthTaskRow";
import { taskContentScroll } from "./taskDrawerLayout";
import { useGrowthTaskActions } from "./useGrowthTaskActions";

const TASK_DRAG_MIME = "application/x-island-growth-task";
const MAX_CELL_PILLS = 3;

const isWeekend = (weekday: number) => weekday === 0 || weekday === 6;

interface Props extends TaskViewProps {
  onNewTask: (defaults?: GrowthTaskDefaults) => void;
}

/**
 * Month calendar scheduling view for the expanded Today drawer.
 * Displays multi-day task bars coloured by capability domain, supports dragging
 * any task (from the grid, the day pane, or the unscheduled pool) onto a date
 * cell to shift its range, and lets users quick-add directly into the selected
 * day.
 */
export default function GrowthTaskCalendarView({
  today,
  tasks,
  buckets,
  capabilityColors,
  onOpenTask,
  onNewTask,
  onDeleteTask,
  onTaskToggled,
  onRescheduleTask,
  onChanged,
}: Props) {
  const { t, lang } = useT();
  const locale = lang === "zh" ? "zh-CN" : "en-US";
  const weekStart: 0 | 1 = lang === "zh" ? 1 : 0;
  const { togglingIds, toggle } = useGrowthTaskActions(onChanged, onTaskToggled);

  const [wrapRef, wrapSize] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const stacked = wrapSize.width < 768 || wrapSize.height < 400;
  // Only the stacked calendar scrolls as one list. In the two-column layout
  // the inspector lists own their gutters independently.
  const inspectorRows = stacked ? "" : taskContentScroll;
  const shortMonth = wrapSize.width < 384;
  const monthButton = useRef<HTMLButtonElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(true);

  const initialDate = parseDateKey(today) ?? new Date();
  const [selectedDate, setSelectedDate] = useState(today);
  const selected = parseDateKey(selectedDate) ?? initialDate;
  const year = selected.getFullYear();
  const month = selected.getMonth();
  const [gridRef, gridSize] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);

  const taskById = useMemo(() => {
    const map = new Map<number, GrowthTask>();
    for (const item of tasks.open) map.set(item.id, item);
    return map;
  }, [tasks.open]);

  const weekdays = useMemo(() => {
    const sunday = new Date(2024, 0, 7);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(sunday);
      date.setDate(sunday.getDate() + ((weekStart + index) % 7));
      return date.toLocaleDateString(locale, { weekday: "short" });
    });
  }, [locale, weekStart]);

  const gridDays = useMemo(
    () => monthGridDays(year, month, weekStart),
    [year, month, weekStart],
  );
  const weekRows = gridDays.length / 7;

  const monthHeading = useMemo(
    () =>
      new Date(year, month, 1).toLocaleDateString(locale, {
        year: "numeric",
        month: shortMonth ? "short" : "long",
      }),
    [year, month, locale, shortMonth],
  );

  // Keep calendar counts, completed dates and the inspector on the same date rules.
  const tasksByDay = useMemo(() => tasksByDate(tasks, gridDays), [gridDays, tasks]);
  const selectedDayTasks = tasksByDay.get(selectedDate) ?? [];
  // Measure the grid itself. Each row reserves 10px for padding/borders, 20px
  // for the date and 24px per task (20px bar + 4px gap).
  const rowHeight = (gridSize.height - (weekRows - 1) * 4) / weekRows;
  const cellLimit = stacked ? 0 : Math.max(0, Math.min(MAX_CELL_PILLS, Math.floor((rowHeight - 30) / 24)));
  const compact = cellLimit === 0;

  const selectMonth = (nextYear: number, nextMonth: number) => {
    const last = new Date(nextYear, nextMonth + 1, 0).getDate();
    setSelectedDate(dateKey(new Date(nextYear, nextMonth, Math.min(selected.getDate(), last))));
  };

  const closePicker = () => {
    setPickerOpen(false);
    monthButton.current?.focus({ preventScroll: true });
  };

  const selectByKeyboard = (grid: HTMLElement, day: Date, offset: number) => {
    const next = dateKey(addDays(day, offset));
    setSelectedDate(next);
    requestAnimationFrame(() => grid.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus());
  };

  const startTaskDrag = (event: DragEvent, task: GrowthTask) => {
    event.dataTransfer.setData(TASK_DRAG_MIME, String(task.id));
    event.dataTransfer.setData("text/plain", task.title);
    event.dataTransfer.effectAllowed = "move";
  };

  const handleCellDrop = (event: DragEvent, targetDay: string) => {
    event.preventDefault();
    setDragOverDate(null);
    const raw = event.dataTransfer.getData(TASK_DRAG_MIME);
    const id = Number(raw);
    if (!Number.isFinite(id)) return;
    const task = taskById.get(id);
    if (!task) return;
    const shifted = shiftTaskRange(task, targetDay);
    if (task.scheduledDate === shifted.scheduledDate && task.dueDate === shifted.dueDate) return;
    setSelectedDate(targetDay);
    onRescheduleTask(
      task,
      shifted,
      t["growth.tasks.calendar.movedTo"].replace("{date}", shortDateKey(targetDay) || targetDay),
    );
  };

  const selectedDayHeading = dateLabel(selectedDate, lang, {
    month: "long",
    day: "numeric",
    weekday: "short",
  });

  return (
    <div ref={wrapRef} onDragEnd={() => setDragOverDate(null)} className="flex min-h-0 min-w-0 flex-1 flex-col [container-type:inline-size]">
      <div
        className={`flex-1 gap-6 ${
          stacked
            ? taskContentScroll
            : "grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)_clamp(280px,30%,340px)] grid-rows-[minmax(0,1fr)]"
        }`}
      >
        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="mb-3 flex h-11 shrink-0 items-center gap-2">
            <div className="flex min-w-0 items-center gap-1">
              <Button variant="ghost" size="icon-xs" title={t["date.prevMonth"]} onClick={() => selectMonth(year, month - 1)}>
                <ChevronLeft size={16} />
              </Button>
              <Button
                ref={monthButton}
                variant="ghost"
                size="xs"
                active={pickerOpen}
                title={t["date.pickMonth"]}
                aria-label={`${t["date.pickMonth"]} · ${monthHeading}`}
                aria-haspopup="dialog"
                aria-expanded={pickerOpen}
                className={`min-w-0 !shrink ${shortMonth ? "w-32" : lang === "zh" ? "w-40" : "w-60"}`}
                onClick={() => setPickerOpen(true)}
              >
                <span
                  style={seasonTitleStyle}
                  aria-live="polite"
                  className={`truncate font-semibold tabular-nums text-primary ${shortMonth ? "text-body" : "text-lg"}`}
                >
                  {monthHeading}
                </span>
                <ChevronDown size={14} className="shrink-0" />
              </Button>
              <CalendarPopover
                open={pickerOpen}
                anchorRef={monthButton}
                onClose={closePicker}
                label={t["date.pickMonth"]}
              >
                <DateCalendar
                  value={selectedDate}
                  onMonthSelect={(nextYear, nextMonth) => {
                    selectMonth(nextYear, nextMonth);
                    closePicker();
                  }}
                />
              </CalendarPopover>
              <Button variant="ghost" size="icon-xs" title={t["date.nextMonth"]} onClick={() => selectMonth(year, month + 1)}>
                <ChevronRight size={16} />
              </Button>
            </div>
            <Button
              variant="ghost"
              size="xs"
              title={t["growth.tasks.calendar.today"]}
              disabled={selectedDate === today}
              onClick={() => setSelectedDate(today)}
            >
              {t["date.today"]}
            </Button>
          </div>
          <div className="mb-2 grid h-6 shrink-0 grid-cols-7 items-center gap-1">
            {weekdays.map((weekday, index) => (
              <div
                key={weekday}
                className={`text-center text-caption font-medium ${
                  isWeekend((weekStart + index) % 7)
                    ? "text-[var(--accent-2-text)]" : "text-tertiary"
                }`}
              >
                {weekday}
              </div>
            ))}
          </div>
          <div
            ref={gridRef}
            className={`grid grid-cols-7 gap-1 ${stacked ? "shrink-0" : "min-h-0 flex-1"}`}
            style={{
              gridTemplateRows: `repeat(${weekRows}, minmax(${compact ? "44px" : "54px"}, 1fr))`,
            }}
          >
            {gridDays.map((day) => {
              const dateObj = parseDateKey(day);
              const inMonth = dateObj ? dateObj.getMonth() === month : true;
              const weekend = dateObj && isWeekend(dateObj.getDay());
              const isToday = day === today;
              const isSelected = day === selectedDate;
              const isDropTarget = dragOverDate === day;
              const dayItems = tasksByDay.get(day) ?? [];
              const visible = dayItems.slice(0, cellLimit);
              const overflow = dayItems.length - visible.length;

              return (
                <div
                  key={day}
                  role="button"
                  data-day={day}
                  tabIndex={isSelected ? 0 : -1}
                  aria-current={isToday ? "date" : undefined}
                  aria-label={t["growth.tasks.calendar.dayLabel"].replace("{date}", day).replace("{count}", String(dayItems.length))}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedDate(day)}
                  onDoubleClick={() => onNewTask({ date: day })}
                  onKeyDown={event => {
                    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
                    if (offset && dateObj && event.currentTarget.parentElement) {
                      event.preventDefault();
                      selectByKeyboard(event.currentTarget.parentElement, dateObj, offset);
                    } else if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelectedDate(day);
                    }
                  }}
                  onDragOver={(event) => {
                    if (event.dataTransfer.types.includes(TASK_DRAG_MIME)) {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                      if (dragOverDate !== day) setDragOverDate(day);
                    }
                  }}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                      setDragOverDate((current) => (current === day ? null : current));
                    }
                  }}
                  onDrop={(event) => handleCellDrop(event, day)}
                  className={`flex min-h-0 min-w-0 cursor-pointer flex-col gap-1 overflow-hidden rounded-control border p-1 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
                    isDropTarget
                      ? "border-accent bg-accent/20 ring-1 ring-inset ring-accent"
                      : isSelected
                        ? "border-accent/70 bg-accent/10"
                        : !inMonth
                          ? "border-[color:var(--stroke-subtle)] bg-elevated/40 hover:bg-hover/60"
                          : isToday
                            ? "border-accent/40 bg-accent/5 hover:bg-accent/10"
                            : weekend
                              ? "border-[color:var(--stroke-subtle)] bg-[var(--accent-2-muted)] hover:bg-hover"
                              : "border-[color:var(--stroke-subtle)] bg-elevated hover:bg-hover"
                  }`}
                >
                  <div className={compact ? "flex shrink-0 flex-col items-center" : "flex shrink-0 items-center justify-between gap-1"}>
                    <span
                      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-pill px-1 text-caption tabular-nums ${
                        isToday
                          ? "bg-[var(--accent)] font-semibold text-on-accent"
                          : isSelected
                            ? "font-semibold text-[var(--accent-text)]"
                            : !inMonth
                              ? "text-faint"
                              : weekend ? "font-medium text-[var(--accent-2-text)]" : "font-medium text-secondary"
                      }`}
                    >
                      {dateObj?.getDate() ?? day.slice(-2)}
                    </span>
                    {overflow > 0 && (
                      <span className="text-meta leading-none tabular-nums text-tertiary">
                        {compact ? overflow : t["growth.tasks.calendar.more"].replace("{count}", String(overflow))}
                      </span>
                    )}
                  </div>

                  <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-hidden">
                    {visible.map((task) => {
                      const completed = task.completedAt !== null;
                      const overdue = !completed && isTaskOverdue(task, today);
                      const palette = task.capability
                        ? capabilityColors.get(task.capability.id)
                        : undefined;
                      const style =
                        !completed && !overdue && palette
                          ? {
                              backgroundColor: palette.bg,
                              color: palette.name,
                              borderColor: `color-mix(in srgb, ${palette.name} 26%, transparent)`,
                            }
                          : undefined;

                      return (
                        <div
                          key={task.id}
                          draggable={!completed}
                          onDoubleClick={event => event.stopPropagation()}
                          data-tooltip={task.title}
                          onDragStart={(event) => {
                            event.stopPropagation();
                            startTaskDrag(event, task);
                          }}
                          onClick={(event) => {
                            event.stopPropagation();
                            onOpenTask(task);
                          }}
                          style={style}
                          className={`h-5 min-w-0 shrink-0 truncate rounded-control border px-1.5 text-meta leading-[18px] transition-colors ${
                            completed
                              ? "border-transparent bg-hover text-muted line-through"
                              : overdue
                                ? "border-attention/40 bg-attention/10 text-attention"
                                : palette
                                  ? ""
                                  : "border-accent/20 bg-accent/10 text-[var(--accent-text)]"
                          }`}
                        >
                          {task.title}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: selected day + unscheduled pool */}
        <aside className={`flex min-h-0 min-w-0 flex-col gap-6 ${stacked ? "" : "[container-type:inline-size]"}`}>
          <section className={stacked ? "min-w-0" : "flex min-h-0 flex-1 flex-col"}>
            <div className="shrink-0">
              <GrowthSectionHeading title={selectedDayHeading} count={selectedDayTasks.length} />
            </div>
            <GrowthTaskQuickAdd date={selectedDate} />
            <div className={`mt-3 flex-1 ${inspectorRows}`}>
              {selectedDayTasks.length === 0 ? (
                <EmptyState size="card" text={t["growth.tasks.calendar.dayEmpty"]} />
              ) : (
                <ul>
                  {selectedDayTasks.map((task) => {
                    const completed = task.completedAt !== null;
                    return (
                      <li key={task.id}>
                        <GrowthTaskRow
                          task={task}
                          palette={
                            task.capability ? capabilityColors.get(task.capability.id) : undefined
                          }
                          showCapability
                          showChallenge
                          showCompletedDate={completed}
                          toggling={togglingIds.has(task.id)}
                          contextDate={selectedDate}
                          draggable={!completed}
                          onDragStart={(event) => startTaskDrag(event, task)}
                          onOpen={() => onOpenTask(task)}
                          onToggle={() => void toggle(task)}
                          onReschedule={
                            completed ? undefined : (dates) => onRescheduleTask(task, dates)
                          }
                          onDelete={() => onDeleteTask(task)}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          <section className={`flex shrink-0 flex-col ${stacked ? "" : "max-h-[40%]"}`}>
            <div className="shrink-0">
              <GrowthSectionHeading
                title={t["growth.tasks.calendar.unscheduled"]}
                count={buckets.undated.length}
                collapsible={{
                  collapsed: !inboxOpen,
                  label: t["growth.tasks.calendar.unscheduled"],
                  onToggle: () => setInboxOpen(open => !open),
                }}
              />
            </div>
            <div className={inboxOpen ? inspectorRows : "hidden"}>
              {buckets.undated.length === 0 ? (
                <EmptyState size="card" text={t["growth.tasks.calendar.unscheduledEmpty"]} />
              ) : (
                <ul>
                  {buckets.undated.map((task) => (
                    <li key={task.id}>
                      <GrowthTaskRow
                        task={task}
                        palette={
                          task.capability ? capabilityColors.get(task.capability.id) : undefined
                        }
                        showCapability
                        toggling={togglingIds.has(task.id)}
                        draggable
                        onDragStart={(event) => startTaskDrag(event, task)}
                        onOpen={() => onOpenTask(task)}
                        onToggle={() => void toggle(task)}
                        onReschedule={(dates) => onRescheduleTask(task, dates)}
                        onDelete={() => onDeleteTask(task)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
