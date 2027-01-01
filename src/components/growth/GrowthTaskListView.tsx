import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CalendarOff,
  CalendarRange,
  Check,
  CheckCircle2,
  ClockAlert,
  Inbox,
  ListTodo,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import BatchActionBar, { type BatchAction } from "../BatchActionBar";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import GrowthTaskQuickAdd from "./GrowthTaskQuickAdd";
import NavItem from "../NavItem";
import { SidebarNavigation } from "../Sidebar";
import SearchInput from "../SearchInput";
import SelectButton from "../SelectButton";
import SelectModeButton from "../SelectModeButton";
import { ToolbarGroup, ToolbarSortMenu } from "../ToolbarControls";
import { useSettings } from "../../lib/settings";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { capabilityGroupsByDomain } from "../../lib/capabilityGroups";
import { addDays, dateKey, dateLabel, localDateFromStamp } from "../../lib/dates";
import { useMultiSelect } from "../../lib/useMultiSelect";
import {
  bucketGrowthTasks,
  defaultTaskDate,
  compareTasksByDeadline,
  completedDateBucket,
  shiftTaskRange,
  tasksOnDate,
  type CompletedDateBucket,
} from "../../lib/taskDates";
import type {
  GrowthCapability,
  GrowthDomain,
  GrowthTask,
} from "../../shared/models";
import GrowthTasksCard, { type Disclosure, type TaskEmptyKey, type TaskSection } from "./GrowthTasksCard";
import GrowthTaskCalendarView, { useTaskMonth, type TaskDrag } from "./GrowthTaskCalendarView";
import type { GrowthTaskDefaults, TaskViewProps } from "./types";
import { TaskCount } from "./TodayInk";
import { taskContentScroll } from "./taskDrawerLayout";
import styles from "./GrowthTaskDrawer.module.css";

type BucketFilter = "overview" | "upcoming" | "all" | "overdue" | "today" | "soon" | "later" | "undated" | "completed";
type GroupMode = "date" | "capability" | "challenge";

const DATE_GROUP_KEYS = ["overdue", "today", "soon", "later", "undated"] as const;
const DATE_ICONS = { overdue: ClockAlert, today: Sun, soon: CalendarDays, later: ArrowRight, undated: Inbox };
const COMPLETED_GROUP_KEYS: readonly CompletedDateBucket[] = ["today", "yesterday", "week", "earlier"];

interface TaskFilter {
  value: BucketFilter;
  label: string;
  count: number;
  icon: LucideIcon;
  tone?: string;
}

interface Props extends TaskViewProps {
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
  calendar: boolean;
  expanded: boolean;
  narrow: boolean;
  onNewTask: (defaults?: GrowthTaskDefaults) => void;
}

/** The chosen mode determines the left page. Pulling the drawer only
 * changes its accessibility. The right page keeps the same DOM and data. */
export default function GrowthTaskListView({
  today,
  tasks,
  buckets,
  domains,
  capabilities,
  capabilityColors,
  onOpenTask,
  calendar,
  expanded,
  narrow,
  onNewTask,
  onDeleteTask,
  onTaskToggled,
  onRescheduleTask,
  onChanged,
}: Props) {
  const { t, lang } = useT();
  const { values: { task_soon_days: soonDays, task_default_date: defaultDate } } = useSettings();
  const showToast = useToast();
  const stacked = narrow && calendar;
  const [drag, setDrag] = useState<TaskDrag | null>(null);
  const [chosenDay, setChosenDay] = useState<string | null>(null);
  const setSelectedDate = useCallback((date: string) => {
    setChosenDay(date === today ? null : date);
  }, [today]);
  const date = calendar && chosenDay ? chosenDay : today;
  const captureDate = calendar ? date : defaultTaskDate(defaultDate, today);
  const [open, setOpen] = useState<Record<Disclosure, boolean>>({ overdue: true, done: false, undated: false });
  const onDisclosure = useCallback((key: Disclosure) => {
    setOpen(prev => ({ ...prev, [key]: !prev[key] }));
  }, []);
  const [listFilter, changeFilter] = useState<BucketFilter>("overview");
  const filter = calendar ? "overview" : listFilter;
  const overview = filter === "overview";
  const [groupMode, setGroupMode] = useState<GroupMode>("date");
  const [query, setQuery] = useState("");
  const [clearingCompleted, setClearingCompleted] = useState(false);
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const cleanQuery = calendar ? "" : query.trim().toLowerCase();
  // Explicit navigation can move to the start. Changing width never does.
  const location = `${date}|${filter}|${cleanQuery}`;
  const lastLocation = useRef(location);
  useLayoutEffect(() => {
    if (listRef.current && lastLocation.current !== location) listRef.current.scrollTop = 0;
    lastLocation.current = location;
  }, [location]);

  const capabilityGroups = useMemo(
    () => capabilityGroupsByDomain(capabilities, domains),
    [capabilities, domains],
  );

  const groupOptions = useMemo<{ value: GroupMode; label: string }[]>(
    () => [
      { value: "date", label: t["growth.tasks.groupBy.date"] },
      { value: "capability", label: t["growth.tasks.groupBy.capability"] },
      { value: "challenge", label: t["growth.tasks.groupBy.challenge"] },
    ],
    [t],
  );

  // The sidebar and the narrow selector share the same order and bucket totals.
  const filterGroups: TaskFilter[][] = [
    [
      { value: "overview", label: t["growth.tasks.filter.overview"], count: buckets.today.length, icon: BookOpen },
      { value: "all", label: t["growth.tasks.filter.all"], count: tasks.open.length, icon: ListTodo },
      { value: "upcoming", label: t["growth.tasks.upcoming"], count: buckets.soon.length + buckets.later.length, icon: CalendarRange },
    ],
    DATE_GROUP_KEYS.map(value => ({
      value,
      label: t[`growth.tasks.group.${value}`].replace("{days}", soonDays),
      count: buckets[value].length,
      icon: DATE_ICONS[value],
      tone: value === "overdue" && buckets.overdue.length ? "text-attention"
        : value === "today" ? "text-[var(--accent-text)]" : undefined,
    })),
    [{ value: "completed", label: t["growth.tasks.completed"], count: tasks.completed.length, icon: CheckCircle2 }],
  ];
  const isCompletedView = filter === "completed";
  const monthData = useTaskMonth(tasks, calendar ? date : null);
  // The overview already has today's open tasks in buckets. Keep its
  // completion history across tab switches, even after browsing another day.
  const todayDone = useMemo(
    () => tasksOnDate({ open: [], completed: tasks.completed }, today),
    [tasks.completed, today],
  );
  const otherDay = date === today ? undefined : monthData?.tasksByDay.get(date);

  const sections = useMemo<TaskSection[]>(() => {
    const search = (items: GrowthTask[]) => cleanQuery
      ? items.filter(task => [task.title, task.notes, task.capability?.name, task.challenge?.title]
          .some(text => text?.toLowerCase().includes(cleanQuery)))
      : items;

    if (filter === "overview") {
      const isToday = date === today;
      const pending = isToday ? buckets.today : (otherDay ?? []).filter(task => !task.completedAt).sort(compareTasksByDeadline);
      const done = isToday ? todayDone : (otherDay ?? []).filter(task => task.completedAt);
      // A planned interval can include tasks completed on a different day.
      const finishedToday = isToday && done.every(task => localDateFromStamp(task.completedAt) === today);
      const groups: TaskSection[] = [
        { key: "day", label: t["growth.tasks.pending"], accent: "today", items: search(pending), contextDate: date },
        { key: "overdue", label: t["growth.tasks.group.overdue"], accent: "overdue",
          disclosure: "overdue", items: isToday ? search(buckets.overdue) : [] },
        { key: "done", label: t[finishedToday ? "growth.tasks.completedGroup.today" : "growth.tasks.completed"],
          disclosure: "done", items: search(done), contextDate: date },
        { key: "undated", label: t["growth.tasks.calendar.unscheduled"], disclosure: "undated", items: search(buckets.undated) },
      ];
      return groups.filter(group => group.items.length);
    }

    const base = filter === "all" ? tasks.open : filter === "completed" ? tasks.completed
      : filter === "upcoming" ? [...buckets.soon, ...buckets.later] : buckets[filter];
    const filteredTasks = search(base);
    if (!filteredTasks.length) return [];
    if (isCompletedView) {
      const grouped = new Map<CompletedDateBucket, GrowthTask[]>();
      for (const task of filteredTasks) {
        const key = completedDateBucket(task.completedAt, today);
        const list = grouped.get(key) ?? [];
        list.push(task);
        grouped.set(key, list);
      }
      return COMPLETED_GROUP_KEYS.map((key) => ({
        key,
        label: t[`growth.tasks.completedGroup.${key}`],
        accent: "neutral" as const,
        items: grouped.get(key) ?? [],
      })).filter((section) => section.items.length > 0);
    }

    if (groupMode === "date") {
      const grouped = bucketGrowthTasks(filteredTasks, today, Number(soonDays));
      return DATE_GROUP_KEYS.map((key) => ({
        key,
        label: t[`growth.tasks.group.${key}`].replace("{days}", soonDays),
        accent: key === "overdue" ? ("overdue" as const) : key === "today" ? ("today" as const) : ("neutral" as const),
        items: grouped[key],
        contextDate: key === "today" ? today : undefined,
      })).filter((section) => section.items.length > 0);
    }

    if (groupMode === "capability") {
      const grouped = new Map<string, { label: string; items: GrowthTask[]; order: number }>();
      for (const task of filteredTasks) {
        const key = task.capability ? `cap:${task.capability.id}` : "cap:none";
        const label = task.capability?.name ?? t["growth.tasks.capabilityNone"];
        const entry = grouped.get(key) ?? {
          label,
          items: [],
          order: task.capability ? 0 : 1,
        };
        entry.items.push(task);
        grouped.set(key, entry);
      }
      return [...grouped.entries()]
        .sort((a, b) => a[1].order - b[1].order || a[1].label.localeCompare(b[1].label))
        .map(([key, entry]) => ({
          key,
          label: entry.label,
          accent: "neutral" as const,
          items: entry.items.sort(compareTasksByDeadline),
        }));
    }

    const grouped = new Map<string, { label: string; items: GrowthTask[]; order: number }>();
    for (const task of filteredTasks) {
      const key = task.challenge ? `ch:${task.challenge.id}` : "ch:none";
      const label = task.challenge?.title ?? t["growth.tasks.challengeNone"];
      const entry = grouped.get(key) ?? {
        label,
        items: [],
        order: task.challenge ? 0 : 1,
      };
      entry.items.push(task);
      grouped.set(key, entry);
    }
    return [...grouped.entries()]
      .sort((a, b) => a[1].order - b[1].order || a[1].label.localeCompare(b[1].label))
      .map(([key, entry]) => ({
        key,
        label: entry.label,
        accent: "neutral" as const,
        items: entry.items.sort(compareTasksByDeadline),
      }));
  }, [filter, cleanQuery, soonDays, todayDone, otherDay, date, today, buckets, tasks, isCompletedView, groupMode, t]);

  // Selection follows visible rows only. Overview actions operate on open
  // work. Reopening a batch belongs to the completed-history category.
  const { visibleIds, taskById } = useMemo(() => {
    const taskById = new Map<number, GrowthTask>();
    for (const section of sections) {
      if (section.disclosure && (!open[section.disclosure] || section.disclosure === "done")) continue;
      for (const task of section.items) taskById.set(task.id, task);
    }
    return { visibleIds: [...taskById.keys()], taskById };
  }, [sections, open]);

  const scopeKey = `${calendar ? "calendar" : "list"}|${groupMode}|${location}`;
  const multi = useMultiSelect({
    scopeKey: `${expanded && !calendar}|${scopeKey}`, keys: visibleIds, containerRef: listRef,
  });

  const selectedTasks = useMemo(
    () =>
      [...multi.selected]
        .map((id) => taskById.get(id))
        .filter((task): task is GrowthTask => task !== undefined),
    [multi.selected, taskById],
  );

  const runBatch = async (
    work: (task: GrowthTask) => Promise<unknown>,
    messageKey: "growth.tasks.batchUpdated" | "growth.tasks.batchDeleted",
  ) => {
    if (batchBusy || selectedTasks.length === 0) return;
    setBatchBusy(true);
    let succeeded = 0;
    try {
      for (const task of selectedTasks) {
        await work(task);
        succeeded += 1;
      }
      multi.exit();
      onChanged();
      showToast(t[messageKey].replace("{count}", String(succeeded)), "success");
    } catch {
      if (succeeded > 0) onChanged();
      showToast(t["common.actionFailed"], "error");
      throw new Error("batch failed");
    } finally {
      setBatchBusy(false);
    }
  };

  const batchActions = useMemo<BatchAction[]>(() => {
    const items: BatchAction[] = [
      {
        key: "toggle",
        label: isCompletedView ? t["growth.tasks.batchReopen"] : t["growth.tasks.batchComplete"],
        icon: isCompletedView ? RotateCcw : Check,
        onClick: () =>
          void runBatch(
            (task) =>
              isCompletedView
                ? window.desktop.reopenGrowthTask(task.id)
                : window.desktop.completeGrowthTask(task.id),
            "growth.tasks.batchUpdated",
          ).catch(() => {}),
      },
    ];
    if (!isCompletedView) {
      items.push({
        key: "reschedule",
        label: t["growth.tasks.batchReschedule"],
        icon: CalendarDays,
        menu: [
          {
            label: t["growth.tasks.rescheduleToday"],
            onClick: () =>
              void runBatch(
                (task) => window.desktop.updateGrowthTask(task.id, shiftTaskRange(task, today)),
                "growth.tasks.batchUpdated",
              ).catch(() => {}),
          },
          {
            label: t["growth.tasks.rescheduleTomorrow"],
            onClick: () => {
              const tomorrow = dateKey(addDays(new Date(), 1));
              void runBatch(
                (task) => window.desktop.updateGrowthTask(task.id, shiftTaskRange(task, tomorrow)),
                "growth.tasks.batchUpdated",
              ).catch(() => {});
            },
          },
          {
            label: t["growth.tasks.rescheduleNextWeek"],
            onClick: () => {
              const nextWeek = dateKey(addDays(new Date(), 7));
              void runBatch(
                (task) => window.desktop.updateGrowthTask(task.id, shiftTaskRange(task, nextWeek)),
                "growth.tasks.batchUpdated",
              ).catch(() => {});
            },
          },
          {
            label: t["growth.tasks.rescheduleClear"],
            icon: <CalendarOff size={14} />,
            onClick: () =>
              void runBatch(
                (task) =>
                  window.desktop.updateGrowthTask(task.id, { scheduledDate: null, dueDate: null }),
                "growth.tasks.batchUpdated",
              ).catch(() => {}),
          },
        ],
      });
      if (capabilities.length > 0) {
        items.push({
          key: "capability",
          label: t["growth.tasks.batchCapability"],
          icon: Sparkles,
          menu: [
            {
              label: t["growth.tasks.capabilityNone"],
              onClick: () =>
                void runBatch(
                  (task) =>
                    window.desktop.updateGrowthTask(task.id, {
                      capabilityId: null,
                      challengeId: null,
                    }),
                  "growth.tasks.batchUpdated",
                ).catch(() => {}),
            },
            ...capabilityGroups.map((group) => ({
              label: group.label,
              children: group.options.map((option) => ({
                label: option.label,
                onClick: () =>
                  void runBatch(
                    (task) => {
                      const nextCapId = Number(option.value);
                      return window.desktop.updateGrowthTask(task.id, {
                        capabilityId: nextCapId,
                        ...(task.challenge && task.capability?.id !== nextCapId
                          ? { challengeId: null }
                          : {}),
                      });
                    },
                    "growth.tasks.batchUpdated",
                  ).catch(() => {}),
              })),
            })),
          ],
        });
      }
    }
    items.push({
      key: "delete",
      label: t["menu.delete"],
      icon: Trash2,
      variant: "ghost-danger",
      onClick: () => setBatchDeleting(true),
    });
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCompletedView, t, today, capabilities.length, capabilityGroups, selectedTasks, batchBusy]);

  const clearCompleted = async () => {
    try {
      const removed = await window.desktop.clearCompletedGrowthTasks();
      onChanged();
      if (removed > 0) {
        showToast(t["growth.tasks.clearedToast"].replace("{count}", String(removed)), "success");
      }
    } catch {
      showToast(t["common.deleteFailed"], "error");
      throw new Error("clear failed");
    }
  };

  const filtered = !overview || !!cleanQuery;
  const context = filtered
    ? [filterGroups.flat().find(item => item.value === filter)?.label, query.trim()].filter(Boolean).join(" · ")
    : dateLabel(date, lang, {
        year: date.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
        month: "short", day: "numeric", weekday: "short",
      });
  const [beforeCount, afterCount] = t["growth.tasks.todayRemaining"].split("{count}");
  let emptyKey: TaskEmptyKey | undefined;
  if (overview && !cleanQuery) {
    const hasPending = sections.some(section => section.key === "day" || section.key === "overdue");
    const hasDone = sections.some(section => section.disclosure === "done");
    if (!hasPending && date === today) emptyKey = hasDone ? "todayDone" : "todayEmpty";
    if (!hasPending && !hasDone && date !== today) emptyKey = "calendar.dayEmpty";
  } else if (!sections.length) {
    if (cleanQuery) emptyKey = "filterEmpty";
    else if (filter === "undated") emptyKey = "calendar.unscheduledEmpty";
    else if (filter === "all") emptyKey = tasks.completed.length ? "allDone" : "cardEmpty";
    else emptyKey = "filterEmpty";
  }

  const tools = (
    <div className={`${styles.tools} flex min-w-0 flex-wrap items-center gap-2`}>
      {narrow && (
        <SelectButton
          variant="pill"
          keyboard
          className="w-full max-w-48"
          value={filter}
          options={filterGroups.flatMap((group, groupIndex) =>
            group.map(({ value, label, count, icon: Icon, tone }, index) => ({
              value,
              label: `${label} · ${count}`,
              icon: <Icon size={14} className={tone} />,
              dividerBefore: groupIndex > 0 && index === 0,
            }))
          )}
          onChange={value => changeFilter(value as BucketFilter)}
        />
      )}
      <SearchInput
        wrapperClassName={narrow ? "min-w-0 flex-[1_1_10rem]" : "w-full"}
        value={query}
        onChange={setQuery}
        placeholder={t["growth.tasks.searchPlaceholder"]}
        aria-label={t["growth.tasks.searchPlaceholder"]}
      />
      <ToolbarGroup>
        {isCompletedView ? (
          <Button
            variant="ghost-danger"
            size="icon-sm"
            title={t["growth.tasks.clearCompleted"]}
            disabled={tasks.completed.length === 0 || !!query}
            onClick={() => setClearingCompleted(true)}
          >
            <Trash2 size={16} />
          </Button>
        ) : !overview && (
          <ToolbarSortMenu
            title={t["growth.tasks.groupBy"]}
            value={groupMode}
            options={groupOptions}
            onSort={setGroupMode}
          />
        )}
        <SelectModeButton
          active={multi.active}
          disabled={!visibleIds.length && !multi.active}
          onToggle={() => (multi.active ? multi.exit() : multi.enter())}
        />
      </ToolbarGroup>
    </div>
  );

  return (
    <div
      className={stacked ? `flex-1 gap-4 ${taskContentScroll}` : "contents"}
      onDragStartCapture={event => {
        if (!expanded && calendar && event.target instanceof Element && event.target.closest("[draggable=true]")) event.preventDefault();
      }}
      onDragEnd={() => setDrag(null)}
    >
      <div
        inert={!expanded}
        className={narrow ? "min-w-0" : `${styles.companion} flex flex-col ${calendar ? "overflow-x-hidden overflow-y-auto" : ""}`}
      >
        {monthData ? (
          <GrowthTaskCalendarView monthData={monthData}
            today={today} tasks={tasks} capabilityColors={capabilityColors}
            selectedDate={date} setSelectedDate={setSelectedDate} stacked={stacked}
            drag={drag} setDrag={setDrag} onNewTask={onNewTask}
            onOpenTask={onOpenTask} onRescheduleTask={onRescheduleTask}
          />
        ) : narrow ? tools : (
          <nav
            aria-label={t["growth.tasks.drawerTitle"]}
            className={`${styles.index} flex min-h-0 flex-1 flex-col gap-3 [container-type:inline-size]`}
          >
            {tools}
            <SidebarNavigation className="-mr-2 grid min-h-0 shrink grid-cols-[min(100%,100cqw)] gap-4 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]">
              {filterGroups.map(group => (
                <div key={group[0].value} className="grid min-w-0 gap-1">
                  {group.map(({ value, label, icon: Icon, count, tone }) => (
                    <NavItem
                      key={value}
                      active={filter === value}
                      leading={<Icon size={16} className={tone} />}
                      label={label}
                      trailing={<span className={tone}>{count}</span>}
                      onClick={() => changeFilter(value)}
                    />
                  ))}
                </div>
              ))}
            </SidebarNavigation>
          </nav>
        )}
      </div>

      <div className={`relative flex min-w-0 flex-col gap-3 [container-type:inline-size] ${stacked ? "" : "min-h-0 flex-1"}`}>
        <div className="flex h-6 shrink-0 items-center justify-between gap-2 px-1">
          <span className={`${styles.groupTitle} truncate text-control font-semibold text-secondary`}>{context}</span>
          {filtered || date !== today ? (
            <Button
              variant="plain" size="xs"
              onClick={() => {
                if (calendar) setSelectedDate(today);
                else {
                  changeFilter("overview");
                  setQuery("");
                }
              }}
            >{t["growth.tasks.calendar.today"]}</Button>
          ) : (
            <span aria-live="polite" aria-atomic="true" className="shrink-0 text-caption text-tertiary">
              {beforeCount}<TaskCount key={buckets.today.length} count={buckets.today.length} total />{afterCount}
            </span>
          )}
        </div>
        <div className={stacked ? "" : `max-h-[50%] shrink-0 py-2 -my-2 ${taskContentScroll}`}>
          <GrowthTaskQuickAdd
            date={captureDate} filtered={captureDate !== date || (filtered && (filter !== "all" || !!cleanQuery))}
            domains={domains} capabilities={capabilities} onNewTask={onNewTask} onChanged={onChanged}
          />
        </div>
        <GrowthTasksCard
          listRef={listRef} sections={sections} open={open} onDisclosure={onDisclosure}
          scopeKey={`${scopeKey}|${open.overdue}|${open.done}|${open.undated}`}
          today={today} emptyKey={emptyKey} stacked={stacked}
          selectable={multi.active} selected={multi.selected} onSelect={multi.toggle}
          onDrag={calendar ? setDrag : undefined}
          capabilityColors={capabilityColors} onOpenTask={onOpenTask} onDeleteTask={onDeleteTask}
          onTaskToggled={onTaskToggled} onRescheduleTask={onRescheduleTask} onChanged={onChanged}
        />
        <BatchActionBar
          active={multi.active}
          selectedCount={multi.count}
          actions={batchActions}
          onSelectAll={multi.selectAll}
          onDeselectAll={multi.allSelected ? multi.clear : undefined}
          onExit={multi.exit}
        />
      </div>

      <ConfirmDialog
        open={clearingCompleted}
        message={t["growth.tasks.clearCompletedConfirm"].replace(
          "{count}",
          String(tasks.completed.length),
        )}
        confirmLabel={t["growth.tasks.clearCompleted"]}
        onConfirm={clearCompleted}
        onClose={() => setClearingCompleted(false)}
      />

      <ConfirmDialog
        open={batchDeleting}
        message={t["growth.tasks.batchDeleteConfirm"].replace("{count}", String(multi.count))}
        confirmLabel={t["menu.delete"]}
        onConfirm={() =>
          runBatch(
            (task) => window.desktop.deleteGrowthTask(task.id),
            "growth.tasks.batchDeleted",
          )
        }
        onClose={() => setBatchDeleting(false)}
      />
    </div>
  );
}
