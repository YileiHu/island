import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import Button from "../Button";
import DateCalendar from "../DateCalendar";
import { CalendarPopover } from "../DateField";
import EmptyState from "../EmptyState";
import IslandHorizon from "../IslandHorizon";
import GrowthTaskQuickAdd from "./GrowthTaskQuickAdd";
import GrowthSectionHeading from "./GrowthSectionHeading";
import { useElementSize } from "../useElementSize";
import { useT } from "../../i18n";
import { addDays, dateKey, dateKeySpan, dateLabel, localDateFromStamp, monthLabel, parseDateKey, shortDateKey } from "../../lib/dates";
import { animateMotion, motionDurationMs, motionEasing } from "../../lib/motion";
import { useFlip } from "../../lib/useFlip";
import {
  isTaskOverdue,
  layoutTaskWeeks,
  monthGridDays,
  shiftTaskRange,
  tasksByDate,
} from "../../lib/taskDates";
import type { GrowthTask } from "../../shared/models";
import type { GrowthTaskDefaults, TaskViewProps } from "./types";
import GrowthTaskRow from "./GrowthTaskRow";
import { taskContentScroll } from "./taskDrawerLayout";
import { useGrowthTaskActions } from "./useGrowthTaskActions";
import desk from "./TodayDesk.module.css";
import styles from "./GrowthTaskCalendarView.module.css";
import { InkCircle, InkUnderline } from "./TodayInk";

const TASK_DRAG_MIME = "application/x-island-growth-task";
const DATE_HEIGHT = 26;
const ENTRY_PITCH = 22;

const isWeekend = (weekday: number) => weekday === 0 || weekday === 6;

// Date cells and task strips are siblings. Resolve both from the same grid,
// including when the pointer is over a strip belonging to another task.
function gridIndex(event: DragEvent, grid: HTMLElement, weeks: number) {
  const rect = grid.getBoundingClientRect();
  const column = Math.floor((event.clientX - rect.left) * 7 / rect.width);
  const row = Math.floor((event.clientY - rect.top) * weeks / rect.height);
  return Math.max(0, Math.min(row, weeks - 1)) * 7 + Math.max(0, Math.min(column, 6));
}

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
  const [drag, setDrag] = useState<{ id: number; grabbedDate?: string } | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<number | null>(null);
  const dayList = useRef<HTMLDivElement>(null);
  const inboxList = useRef<HTMLDivElement>(null);
  useFlip(dayList, { grouped: true, resetKey: selectedDate });
  useFlip(inboxList, { grouped: true, resetKey: inboxOpen });

  // Move just the reflected light, never the live grid or its drop targets.
  const sheen = useRef<HTMLSpanElement>(null);
  const page = year * 12 + month;
  const lastPage = useRef(page);
  useLayoutEffect(() => {
    const direction = Math.sign(page - lastPage.current);
    lastPage.current = page;
    const layer = sheen.current;
    if (!direction || !layer || document.hidden || layer.closest("[inert]")) return;
    const duration = motionDurationMs("base");
    if (!duration || !layer.getClientRects().length) return;
    const turn = animateMotion(layer, [
      { opacity: 0, transform: `scaleY(${direction}) translateY(36%)` },
      { opacity: 0.26, offset: 0.32 },
      { opacity: 0, transform: `scaleY(${direction}) translateY(-38%)` },
    ], { duration, easing: motionEasing("in-out") });
    return () => turn.cancel();
  }, [page]);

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
  // A stacked sheet owns its height. Keep text at readable widths, otherwise
  // print the same layout in miniature with room for the hidden count below.
  const narrow = gridSize.width < 392;
  const rowHeight = stacked ? (narrow ? 56 : 72) : gridSize.height / weekRows;
  const compact = narrow || rowHeight < DATE_HEIGHT + ENTRY_PITCH;
  const pitch = compact ? 5 : ENTRY_PITCH;
  const lanes = Math.max(1, Math.min(compact ? 3 : 4,
    Math.floor((rowHeight - DATE_HEIGHT - (compact ? 15 : 0)) / pitch)));
  const { entries, hidden } = useMemo(
    () => layoutTaskWeeks(gridDays, tasksByDay, lanes),
    [gridDays, tasksByDay, lanes],
  );

  const rangeLabel = (start: string, end: string) => {
    if (start === end) return shortDateKey(start) || start;
    const crossYear = start.slice(0, 4) !== end.slice(0, 4);
    return t["growth.tasks.calendar.range"]
      .replace("{start}", crossYear ? start : shortDateKey(start))
      .replace("{end}", crossYear ? end : shortDateKey(end))
      .replace("{count}", String(dateKeySpan(start, end)));
  };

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

  const startTaskDrag = (event: DragEvent, task: GrowthTask, grabbedDate?: string) => {
    setDrag({ id: task.id, grabbedDate });
    event.dataTransfer.setData(TASK_DRAG_MIME, String(task.id));
    event.dataTransfer.setData("text/plain", task.title);
    event.dataTransfer.effectAllowed = "move";
  };

  const clearDrag = () => {
    setDrag(null);
    setDragOverDate(null);
    setHighlight(null);
  };
  const draggingTask = drag && taskById.get(drag.id);
  const preview = draggingTask && dragOverDate
    ? shiftTaskRange(draggingTask, dragOverDate, drag.grabbedDate)
    : null;
  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes(TASK_DRAG_MIME)) return;
    event.preventDefault();
    clearDrag();
    if (!drag || !draggingTask || Number(event.dataTransfer.getData(TASK_DRAG_MIME)) !== drag.id) return;
    const task = draggingTask;
    const targetDay = gridDays[gridIndex(event, event.currentTarget, weekRows)];
    if (targetDay === drag.grabbedDate) return;
    const shifted = shiftTaskRange(task, targetDay, drag.grabbedDate);
    if (task.scheduledDate === shifted.scheduledDate && task.dueDate === shifted.dueDate) return;
    setSelectedDate(targetDay);
    onRescheduleTask(
      task,
      shifted,
      t["growth.tasks.calendar.movedTo"].replace("{date}", rangeLabel(shifted.scheduledDate, shifted.dueDate)),
    );
  };

  const selectedDayHeading = dateLabel(selectedDate, lang, {
    month: "long",
    day: "numeric",
    weekday: "short",
  });

  return (
    <div ref={wrapRef} onDragEnd={clearDrag} className="flex min-h-0 min-w-0 flex-1 flex-col [container-type:inline-size]">
      <div
        className={`flex-1 gap-6 ${
          stacked
            ? taskContentScroll
            : "grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)_clamp(280px,30%,340px)] grid-rows-[minmax(0,1fr)]"
        }`}
      >
        <div className={`${desk.stock} ${styles.calendar} relative flex min-h-0 min-w-0 flex-col`}>
          <header className="relative flex h-12 shrink-0 items-center justify-between gap-1">
            {!preview && gridSize.width >= 520 && (
              <IslandHorizon className="absolute bottom-0 left-1/2 w-36 -translate-x-1/2 opacity-[calc(0.52*var(--grain))]" />
            )}
            <Button
              ref={monthButton}
              variant="plain"
              size="xs"
              title={t["date.pickMonth"]}
              aria-label={`${t["date.pickMonth"]} · ${monthHeading}`}
              aria-haspopup="dialog"
              aria-expanded={pickerOpen}
              className={`${styles.monthButton} min-w-0 !shrink ${preview && shortMonth ? "!hidden" : ""}`}
              onClick={() => setPickerOpen(true)}
            >
              <span aria-live="polite" className="relative flex min-w-0 items-baseline gap-2 tabular-nums">
                <span className="truncate font-semibold">{monthLabel(selectedDate, lang, shortMonth ? "short" : "long")}</span>
                <span className="text-caption tracking-wider text-tertiary">{year}</span>
                <InkUnderline className={styles.monthLine} />
              </span>
              <ChevronDown size={13} className="shrink-0" aria-hidden />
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
            {preview ? (
              <span className="truncate text-caption font-medium tabular-nums text-[var(--accent-text)]" role="status">
                {rangeLabel(preview.scheduledDate, preview.dueDate)}
              </span>
            ) : (
              <div className="flex shrink-0 items-center gap-1">
                <Button variant="plain" size="icon-xs" title={t["date.prevMonth"]} onClick={() => selectMonth(year, month - 1)}>
                  <ChevronLeft size={16} />
                </Button>
                <Button
                  variant="plain"
                  size="xs"
                  title={t["growth.tasks.calendar.today"]}
                  disabled={selectedDate === today}
                  onClick={() => setSelectedDate(today)}
                  className="!px-1.5"
                >
                  {t["date.today"]}
                </Button>
                <Button variant="plain" size="icon-xs" title={t["date.nextMonth"]} onClick={() => selectMonth(year, month + 1)}>
                  <ChevronRight size={16} />
                </Button>
              </div>
            )}
          </header>
          <div className={`${styles.weekdays} grid h-6 shrink-0 grid-cols-7 items-center`}>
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
            className={`${styles.grid} relative grid grid-cols-7 ${stacked ? "shrink-0" : "min-h-0 flex-1"}`}
            style={{ gridTemplateRows: `repeat(${weekRows}, ${stacked ? `${rowHeight}px` : "minmax(0, 1fr)"})` }}
            data-compact={compact || undefined}
            onDragOver={event => {
              if (!draggingTask || !event.dataTransfer.types.includes(TASK_DRAG_MIME)) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              const day = gridDays[gridIndex(event, event.currentTarget, weekRows)];
              if (dragOverDate !== day) setDragOverDate(day);
            }}
            onDragLeave={event => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOverDate(null);
            }}
            onDrop={handleDrop}
          >
            <span aria-hidden className={styles.turn}><span ref={sheen} /></span>
            {gridDays.map((day, index) => {
              const dateObj = parseDateKey(day)!;
              const inMonth = dateObj.getMonth() === month;
              const weekend = isWeekend(dateObj.getDay());
              const isToday = day === today;
              const isSelected = day === selectedDate;
              const isDropTarget = dragOverDate === day;
              const count = tasksByDay.get(day)?.length ?? 0;
              return (
                <div
                  key={day}
                  role="button"
                  data-day={day}
                  data-drop-target={isDropTarget || undefined}
                  data-in-range={(preview && day >= preview.scheduledDate && day <= preview.dueDate) || undefined}
                  tabIndex={isSelected ? 0 : -1}
                  aria-current={isToday ? "date" : undefined}
                  aria-label={t["growth.tasks.calendar.dayLabel"].replace("{date}", day).replace("{count}", String(count))}
                  aria-pressed={isSelected}
                  style={{ gridRow: Math.floor(index / 7) + 1, gridColumn: index % 7 + 1 }}
                  onClick={() => setSelectedDate(day)}
                  onDoubleClick={() => onNewTask({ date: day })}
                  onKeyDown={event => {
                    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
                    if (offset && event.currentTarget.parentElement) {
                      event.preventDefault();
                      selectByKeyboard(event.currentTarget.parentElement, dateObj, offset);
                    } else if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelectedDate(day);
                    }
                  }}
                  className={`${styles.dayCell} relative min-h-0 min-w-0 cursor-pointer overflow-hidden transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
                    !inMonth ? styles.outside : weekend ? styles.weekend : ""
                  }`}
                >
                  <div className={`flex items-center ${compact ? "justify-center" : "justify-between"}`} style={{ height: DATE_HEIGHT }}>
                    <span className={`relative inline-flex h-5 min-w-5 items-center justify-center text-caption tabular-nums ${
                      isToday || isSelected || isDropTarget
                        ? "font-semibold text-[var(--accent-text)]"
                        : !inMonth ? "text-faint" : weekend ? "font-medium text-[var(--accent-2-text)]" : "font-medium text-secondary"
                    }`}>
                      {dateObj.getDate()}
                      {isToday && <InkCircle className="h-6 w-7" />}
                      {!isToday && (isSelected || isDropTarget) && <InkUnderline className={styles.dayLine} />}
                    </span>
                    {hidden[index] > 0 && (
                      <span className={`${styles.more} truncate text-meta leading-none tabular-nums text-tertiary`}>
                        {t["growth.tasks.calendar.more"].replace("{count}", String(hidden[index]))}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            {entries.map(({ task, first, last, range, lane }) => {
              const completed = task.completedAt !== null;
              const overdue = !completed && isTaskOverdue(task, today);
              const palette = task.capability && capabilityColors.get(task.capability.id);
              const before = range && range.start < gridDays[first];
              const after = range && range.end > gridDays[last];
              const strip = {
                className: styles.entry,
                "data-strip": !!range || undefined,
                "data-before": before || undefined,
                "data-after": after || undefined,
                "data-done": completed || undefined,
                "data-overdue": overdue || undefined,
                style: {
                  gridColumn: `${first % 7 + 1} / span ${last - first + 1}`,
                  gridRow: Math.floor(first / 7) + 1,
                  marginTop: DATE_HEIGHT + lane * pitch,
                  "--ink": palette?.name ?? "var(--accent-text)",
                } as CSSProperties,
              };
              const key = `${task.id}-${gridDays[first]}`;
              if (compact) return <span key={key} aria-hidden {...strip} />;
              const dates = range ? rangeLabel(range.start, range.end) : gridDays[first];
              const finished = localDateFromStamp(task.completedAt);
              const status = finished && (range || finished !== dates)
                ? t["growth.tasks.completedAt"].replace("{date}", finished)
                : completed ? t["growth.tasks.completed"] : overdue ? t["growth.tasks.group.overdue"] : "";
              const label = `${task.title}\n${dates}${status ? ` · ${status}` : ""}`;
              return (
                <Button
                  key={key}
                  {...strip}
                  variant="plain"
                  size="xs"
                  title={label}
                  aria-label={label}
                  tabIndex={gridDays[first] <= selectedDate && selectedDate <= gridDays[last] ? 0 : -1}
                  data-highlight={(range && highlight === task.id) || undefined}
                  data-dragging={drag?.id === task.id || undefined}
                  draggable={!completed}
                  onMouseEnter={() => { if (before || after) setHighlight(task.id); }}
                  onMouseLeave={() => setHighlight(null)}
                  onFocus={() => { if (before || after) setHighlight(task.id); }}
                  onBlur={() => setHighlight(null)}
                  onDragStart={event => {
                    const grid = event.currentTarget.parentElement;
                    if (completed || !grid) return event.preventDefault();
                    const index = gridIndex(event, grid, weekRows);
                    startTaskDrag(event, task, gridDays[Math.max(first, Math.min(last, index))]);
                  }}
                  onClick={() => onOpenTask(task)}
                >
                  {before ? <ChevronLeft size={12} aria-hidden /> : completed ? <Check size={12} aria-hidden /> : null}
                  <span className="min-w-0 truncate">{task.title}</span>
                  {after && <ChevronRight size={12} className="ml-auto" aria-hidden />}
                </Button>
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
            <div ref={dayList} className={`relative mt-3 flex-1 ${inspectorRows}`}>
              {selectedDayTasks.length === 0 ? (
                <EmptyState size="card" text={t["growth.tasks.calendar.dayEmpty"]} />
              ) : (
                <ul>
                  {selectedDayTasks.map((task) => {
                    const completed = task.completedAt !== null;
                    return (
                      <li key={task.id} data-flip-id={task.id}>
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
            <div ref={inboxList} className={inboxOpen ? `relative ${inspectorRows}` : "hidden"}>
              {buckets.undated.length === 0 ? (
                <EmptyState size="card" text={t["growth.tasks.calendar.unscheduledEmpty"]} />
              ) : (
                <ul>
                  {buckets.undated.map((task) => (
                    <li key={task.id} data-flip-id={task.id}>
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
