import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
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
import { useElementSize } from "../useElementSize";
import EmptyState from "../EmptyState";
import GrowthTaskQuickAdd from "./GrowthTaskQuickAdd";
import NavItem from "../NavItem";
import { SidebarNavigation } from "../Sidebar";
import SearchInput from "../SearchInput";
import SelectButton from "../SelectButton";
import SelectModeButton from "../SelectModeButton";
import { ToolbarGroup, ToolbarSortMenu } from "../ToolbarControls";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { capabilityGroupsByDomain } from "../../lib/capabilityGroups";
import { addDays, dateKey } from "../../lib/dates";
import { selectionEdgeAt } from "../../lib/selectionEdge";
import { useCompactPane } from "../../lib/useCompactPane";
import { useMultiSelect } from "../../lib/useMultiSelect";
import {
  bucketGrowthTasks,
  compareTasksByDeadline,
  completedDateBucket,
  shiftTaskRange,
  type CompletedDateBucket,
} from "../../lib/taskDates";
import type {
  GrowthCapability,
  GrowthDomain,
  GrowthTask,
} from "../../shared/models";
import type { TaskViewProps } from "./types";
import GrowthTaskRow from "./GrowthTaskRow";
import { SailingVignette, TaskCount } from "./TodayInk";
import { taskContentScroll } from "./taskDrawerLayout";
import styles from "./GrowthTaskDrawer.module.css";
import { useFlip } from "../../lib/useFlip";
import { useGrowthTaskActions } from "./useGrowthTaskActions";

type BucketFilter = "upcoming" | "all" | "overdue" | "today" | "soon" | "later" | "undated" | "completed";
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

interface TaskSection {
  key: string;
  label: string;
  accent?: "overdue" | "today" | "neutral";
  items: GrowthTask[];
}

interface Props extends TaskViewProps {
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
  upcomingRequest: number;
}

/**
 * Full-width task management list inside the expanded Today drawer.
 * Offers inline creation with date + capability, responsive category navigation, text search,
 * date/capability/challenge grouping, completed history, and
 * standard multi-select batch actions.
 */
export default function GrowthTaskListView({
  today,
  tasks,
  buckets,
  domains,
  capabilities,
  capabilityColors,
  onOpenTask,
  upcomingRequest,
  onDeleteTask,
  onTaskToggled,
  onRescheduleTask,
  onChanged,
}: Props) {
  const { t } = useT();
  const showToast = useToast();
  const [paneRef, narrow] = useCompactPane();
  const [panelRef, size] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const compact = size.width < 720;
  const smallTools = size.width < 440;
  const { togglingIds, toggle } = useGrowthTaskActions(onChanged, onTaskToggled);

  const [filter, setFilter] = useState<BucketFilter>("all");
  const [groupMode, setGroupMode] = useState<GroupMode>("date");
  const [query, setQuery] = useState("");
  const [clearingCompleted, setClearingCompleted] = useState(false);
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const changeFilter = useCallback((next: BucketFilter) => {
    setFilter(next);
    if (listRef.current) listRef.current.scrollTop = 0;
  }, []);
  const handledRequest = useRef(0);
  useLayoutEffect(() => {
    if (handledRequest.current === upcomingRequest) return;
    handledRequest.current = upcomingRequest;
    changeFilter("upcoming");
    setGroupMode("date");
    setQuery("");
  }, [upcomingRequest, changeFilter]);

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
    [{ value: "all", label: t["growth.tasks.filter.all"], count: tasks.open.length, icon: ListTodo }],
    DATE_GROUP_KEYS.map(value => ({
      value,
      label: t[`growth.tasks.group.${value}`],
      count: buckets[value].length,
      icon: DATE_ICONS[value],
      tone: value === "overdue" && buckets.overdue.length ? "text-attention"
        : value === "today" ? "text-[var(--accent-text)]" : undefined,
    })),
    [{ value: "completed", label: t["growth.tasks.completed"], count: tasks.completed.length, icon: CheckCircle2 }],
  ];
  // The temporary aggregate from the peek view must not move the regular rows.
  if (filter === "upcoming") {
    filterGroups.push([{
      value: "upcoming", label: t["growth.tasks.upcoming"], icon: CalendarRange,
      count: buckets.soon.length + buckets.later.length + buckets.undated.length,
    }]);
  }

  const isCompletedView = filter === "completed";

  const filteredTasks = useMemo(() => {
    const base =
      filter === "all"
        ? tasks.open
        : filter === "completed"
          ? tasks.completed
          : filter === "upcoming"
            ? [...buckets.soon, ...buckets.later, ...buckets.undated]
            : buckets[filter];
    const cleanQuery = query.trim().toLowerCase();
    if (!cleanQuery) return base;
    return base.filter((task) => {
      const hay = `${task.title}\n${task.notes}\n${task.capability?.name ?? ""}\n${task.challenge?.title ?? ""}`;
      return hay.toLowerCase().includes(cleanQuery);
    });
  }, [filter, tasks.open, tasks.completed, buckets, query]);

  const sections = useMemo<TaskSection[]>(() => {
    if (filteredTasks.length === 0) return [];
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
      const grouped = bucketGrowthTasks(filteredTasks, today);
      return DATE_GROUP_KEYS.map((key) => ({
        key,
        label: t[`growth.tasks.group.${key}`],
        accent: key === "overdue" ? ("overdue" as const) : key === "today" ? ("today" as const) : ("neutral" as const),
        items: grouped[key],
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
  }, [filteredTasks, isCompletedView, groupMode, today, t]);

  const { visibleIds, groupStarts, taskById } = useMemo(() => {
    const ids: number[] = [];
    const starts = new Set<number>();
    const map = new Map<number, GrowthTask>();
    for (const section of sections) {
      starts.add(ids.length);
      for (const task of section.items) {
        ids.push(task.id);
        map.set(task.id, task);
      }
    }
    return { visibleIds: ids, groupStarts: starts, taskById: map };
  }, [sections]);

  const scopeKey = `${filter}|${groupMode}|${query.trim()}`;
  const multi = useMultiSelect({ scopeKey, keys: visibleIds, containerRef: listRef });

  useFlip(listRef, { grouped: true, resetKey: scopeKey });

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

  let flatCursor = 0;

  return (
    <div ref={paneRef} className="flex min-h-0 min-w-0 flex-1 gap-6">
      {!narrow && (
        <nav
          aria-label={t["growth.tasks.drawerTitle"]}
          className={`${styles.index} flex w-40 shrink-0 flex-col [container-type:inline-size]`}
        >
          <SidebarNavigation className="-mr-2 grid max-h-full shrink-0 grid-cols-[min(100%,100cqw)] gap-4 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]">
            {filterGroups.map(group => (
              <div key={group[0].value} className="grid min-w-0 gap-1 first:min-h-10 first:items-center">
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
          <SailingVignette />
        </nav>
      )}
      <div ref={panelRef} className="relative flex min-h-0 min-w-0 flex-1 flex-col gap-4 [container-type:inline-size]">
        <div className={`max-h-[55%] shrink-0 gap-3 pb-1 ${taskContentScroll}`}>
          <div className={`${styles.tools} flex min-w-0 flex-wrap items-center gap-2`}>
            {narrow && (
              <SelectButton
                variant="pill"
                keyboard
                className={size.width < 520 ? "w-full" : "w-40 shrink-0"}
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
              wrapperClassName="min-w-0 flex-1 max-w-md mr-auto"
              value={query}
              onChange={setQuery}
              placeholder={t["growth.tasks.searchPlaceholder"]}
              aria-label={t["growth.tasks.searchPlaceholder"]}
            />
            <ToolbarGroup>
              {!isCompletedView ? (
                <ToolbarSortMenu
                  title={t["growth.tasks.groupBy"]}
                  value={groupMode}
                  options={groupOptions}
                  onSort={setGroupMode}
                />
              ) : (
                <Button
                  variant="ghost-danger"
                  size={smallTools ? "icon-sm" : "xs"}
                  title={t["growth.tasks.clearCompleted"]}
                  disabled={tasks.completed.length === 0 || !!query}
                  onClick={() => setClearingCompleted(true)}
                >
                  <Trash2 size={smallTools ? 16 : 14} />
                  {!smallTools && t["growth.tasks.clearCompleted"]}
                </Button>
              )}
              <SelectModeButton
                active={multi.active}
                disabled={visibleIds.length === 0}
                onToggle={() => (multi.active ? multi.exit() : multi.enter())}
              />
            </ToolbarGroup>
          </div>
          <GrowthTaskQuickAdd date={today} details filtered={filter !== "all" || !!query} />
        </div>

        {/* Main scrollable list */}
        <div
          ref={listRef}
          tabIndex={-1}
          className={`relative flex-1 gap-6 focus:outline-none ${taskContentScroll} ${
            multi.active ? "pb-24" : ""
          }`}
        >
          {sections.length === 0 ? (
            <EmptyState
              size="card"
              icon={
                !query && filter === "all" && tasks.completed.length > 0 ? (
                  <CheckCircle2 size={24} className="text-[var(--accent-text)]" />
                ) : undefined
              }
              text={
                query || filter !== "all"
                  ? t["growth.tasks.filterEmpty"]
                  : tasks.completed.length > 0
                    ? t["growth.tasks.allDone"]
                    : t["growth.tasks.cardEmpty"]
              }
            />
          ) : (
            sections.map((section) => (
              <section key={section.key} className="space-y-1">
                <div className={`${styles.groupLink} flex h-8 items-baseline gap-2 px-2 py-1`}>
                  <h4
                    className={`${styles.groupTitle} min-w-0 truncate text-control font-semibold ${
                      section.accent === "overdue"
                        ? "text-attention"
                        : section.accent === "today"
                          ? "text-[var(--accent-text)]"
                          : "text-secondary"
                    }`}
                  >
                    {section.label}
                  </h4>
                  <TaskCount count={section.items.length} />
                </div>
                <ul>
                  {section.items.map((task) => {
                    const index = flatCursor;
                    flatCursor += 1;
                    const completed = task.completedAt !== null;
                    return (
                      <li key={task.id} data-flip-id={task.id} data-flip-exit="">
                        <GrowthTaskRow
                          task={task}
                          palette={
                            task.capability ? capabilityColors.get(task.capability.id) : undefined
                          }
                          wide={!compact}
                          contextDate={section.key === "today" && !completed ? today : undefined}
                          showCapability
                          showChallenge
                          showCompletedDate={completed}
                          toggling={togglingIds.has(task.id)}
                          selectable={multi.active}
                          checked={multi.isSelected(task.id)}
                          selectionEdge={selectionEdgeAt(
                            visibleIds,
                            index,
                            multi.selected,
                            groupStarts,
                          )}
                          onSelect={(event) => multi.toggle(task.id, event)}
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
              </section>
            ))
          )}
        </div>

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
