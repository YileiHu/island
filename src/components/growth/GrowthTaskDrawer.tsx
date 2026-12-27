import { Activity, memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { CalendarDays, ListTodo, Maximize2, Minimize2, PanelRightClose } from "lucide-react";
import Button from "../Button";
import { SkeletonRows } from "../Skeleton";
import RetryNotice from "../RetryNotice";
import { ToolbarGroup } from "../ToolbarControls";
import { GrowthTaskEntryProvider } from "./GrowthTaskQuickAdd";
import SegmentedToggle from "../SegmentedToggle";
import { useAnimatedMount } from "../../lib/useAnimatedMount";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import type { queryToday } from "../../lib/objectViews";
import type { PaletteColor } from "../../lib/colors";
import type {
  GrowthCapability,
  GrowthDomain,
  GrowthTask,
} from "../../shared/models";
import type { GrowthTaskDefaults } from "./types";
import GrowthTasksCard from "./GrowthTasksCard";
import GrowthTaskListView from "./GrowthTaskListView";
import GrowthTaskCalendarView from "./GrowthTaskCalendarView";

export type GrowthDrawerState = "collapsed" | "peek" | "expanded";
type DrawerViewMode = "list" | "calendar";
const VIEW_STORAGE_KEY = "ui_growth_today_drawer_view";

export function computeDrawerPeekWidth(containerWidth: number) {
  return containerWidth ? Math.round(Math.min(380, Math.max(320, containerWidth * 0.31))) : 352;
}

function readStoredView(): DrawerViewMode {
  try {
    return localStorage.getItem(VIEW_STORAGE_KEY) === "calendar" ? "calendar" : "list";
  } catch {
    return "list";
  }
}

interface Drag {
  id: number;
  origin: number;
  x: number;
  time: number;
  speed: number;
}

interface Props {
  active: boolean;
  taskStatus: "loading" | "ready" | "failed";
  containerWidth: number;
  narrow: boolean;
  state: GrowthDrawerState;
  onStateChange: (next: GrowthDrawerState) => void;
  result: ReturnType<typeof queryToday>;
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
  capabilityColors: Map<number, PaletteColor>;
  onOpenTask: (task: GrowthTask) => void;
  onNewTask: (defaults?: GrowthTaskDefaults) => void;
  onDeleteTask: (task: GrowthTask) => void;
  onTaskToggled: (task: GrowthTask, action: "completed" | "reopened") => void;
  onChanged: () => void;
}

// Do not build an entire month or history until first opened. While dragging,
// the frame changes on every move, but none of the list data has changed.
const DeskTasks = memo(GrowthTasksCard);
const ListTasks = memo(GrowthTaskListView);
const CalendarTasks = memo(GrowthTaskCalendarView);

function TaskPane({ visible, children }: { visible: boolean; children: ReactNode }) {
  const [visited, setVisited] = useState(visible);
  useLayoutEffect(() => {
    if (visible) setVisited(true);
  }, [visible]);
  if (!visited && !visible) return null;
  return <Activity mode={visible ? "visible" : "hidden"}>{children}</Activity>;
}

export default function GrowthTaskDrawer({
  active, taskStatus, containerWidth, narrow, state, onStateChange, result, domains, capabilities,
  capabilityColors, onOpenTask, onNewTask, onDeleteTask, onTaskToggled, onChanged,
}: Props) {
  const { t } = useT();
  const showToast = useToast();
  const [view, setView] = useState(readStoredView);
  const [upcomingRequest, setUpcomingRequest] = useState(0);
  const [preview, setPreview] = useState<{ width: number; target: GrowthDrawerState } | null>(null);
  const drag = useRef<Drag | null>(null);
  const pause = useRef<number | undefined>(undefined);
  const stopDrag = useCallback(() => {
    window.clearTimeout(pause.current);
    drag.current = null;
    setPreview(null);
  }, []);
  const panel = useRef<HTMLElement>(null);
  const headerAction = useRef<HTMLButtonElement>(null);
  const previous = useRef(state);
  const expanded = state === "expanded";
  const closed = state === "collapsed";
  const { exiting } = useAnimatedMount(!closed, "base");
  const displayExpanded = expanded || (exiting && narrow);
  const peekWidth = computeDrawerPeekWidth(containerWidth);
  // Keep a 64px reveal on the left and 12px for right-3.
  const fullWidth = Math.max(0, containerWidth - 64 - 12);
  const width = displayExpanded || narrow ? fullWidth : peekWidth;
  const back = expanded && !narrow ? "peek" : "collapsed";

  const changeView = useCallback((next: DrawerViewMode) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      /* Keep the in-memory selection. */
    }
  }, []);

  useLayoutEffect(() => {
    stopDrag();
    if (active && !closed && previous.current !== state) {
      headerAction.current?.focus({ preventScroll: true });
    }
    previous.current = state;
    return () => window.clearTimeout(pause.current);
  }, [state, active, closed, containerWidth, stopDrag]);

  // Menus consume Escape in capture, dialogs and multi-select at document level.
  // Do not take Escape away from the diary when the two panes are side by side.
  useEffect(() => {
    if (closed || !active) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.repeat) return;
      if (document.querySelector('[aria-modal="true"], [data-menu-root]')) return;
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (!drag.current && !panel.current?.contains(target) && target !== document.body) return;
      event.preventDefault();
      if (drag.current) {
        stopDrag();
      } else if (target.matches("input, textarea, select") || target.isContentEditable) {
        headerAction.current?.focus({ preventScroll: true });
      } else {
        onStateChange(back);
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [active, closed, back, onStateChange, stopDrag]);

  const reschedule = useCallback(async (
    task: GrowthTask,
    dates: Pick<GrowthTask, "scheduledDate" | "dueDate">,
    message?: string,
  ) => {
    if (task.scheduledDate === dates.scheduledDate && task.dueDate === dates.dueDate) return;
    try {
      await window.desktop.updateGrowthTask(task.id, dates);
      onChanged();
      showToast(message ?? t["growth.tasks.rescheduledToast"], {
        type: "success",
        action: {
          label: t["common.undo"],
          onClick: async () => {
            try {
              // An older toast must not overwrite a subsequent move or edit.
              const tasks = await window.desktop.getGrowthTasks();
              const current = tasks.open.find(item => item.id === task.id && item.uid === task.uid);
              if (!current || current.scheduledDate !== dates.scheduledDate || current.dueDate !== dates.dueDate) {
                showToast(t["growth.tasks.undoUnavailable"], "error");
                return;
              }
              await window.desktop.updateGrowthTask(task.id, {
                scheduledDate: task.scheduledDate, dueDate: task.dueDate,
              });
              onChanged();
            } catch {
              showToast(t["common.saveFailed"], "error");
            }
          },
        },
      });
    } catch {
      showToast(t["common.saveFailed"], "error");
    }
  }, [onChanged, showToast, t]);

  // Width follows the pointer, but the content keeps its original layout until release.
  // A short flick can move only one step. Pausing discards stale velocity.
  function measure(session: Drag, x: number, paused = false) {
    const delta = session.origin - x;
    const next = Math.min(fullWidth, Math.max(0, width + delta));
    const fast = !paused && performance.now() - session.time < 85 && Math.abs(session.speed) > 0.45;
    let target = state;
    if (Math.abs(delta) >= 12) {
      if (fast && Math.sign(delta) === Math.sign(session.speed)) {
        target = delta > 0 ? "expanded" : back;
      } else if (narrow) {
        target = next < fullWidth * 0.6 ? "collapsed" : "expanded";
      } else if (next < peekWidth * 0.55) {
        target = "collapsed";
      } else if (next > peekWidth + (fullWidth - peekWidth) * 0.4) {
        target = "expanded";
      } else {
        target = "peek";
      }
    }
    return { width: next, target };
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const session = drag.current;
    if (!session || event.pointerId !== session.id) return;
    const now = performance.now();
    const elapsed = now - session.time;
    if (elapsed > 0) {
      session.speed = (session.x - event.clientX) / elapsed;
      session.time = now;
      session.x = event.clientX;
    }
    const x = event.clientX;
    const next = measure(session, x);
    setPreview(next);
    window.clearTimeout(pause.current);
    if (next.target !== measure(session, x, true).target) {
      pause.current = window.setTimeout(() => setPreview(measure(session, x, true)), 85);
    }
  }

  const showUpcoming = useCallback(() => {
    changeView("list");
    setUpcomingRequest(n => n + 1);
    onStateChange("expanded");
  }, [changeView, onStateChange]);

  const shared = {
    today: result.today, tasks: result.tasks, buckets: result.buckets, capabilityColors,
    onOpenTask, onDeleteTask, onTaskToggled, onChanged, onRescheduleTask: reschedule,
  };
  const label = preview?.target === "expanded" ? t["growth.tasks.drawerSnapExpanded"]
    : preview?.target === "peek" ? t["growth.tasks.drawerSnapPeek"] : t["growth.tasks.drawerSnapCollapsed"];
  const visible = active && (!closed || exiting);
  const drawerSummary = (
    <div className="flex min-w-0 items-baseline gap-2">
      <h3 className="truncate text-section font-semibold text-primary">{t["growth.tasks.drawerTitle"]}</h3>
      <span hidden={taskStatus !== "ready"} aria-live="polite" className="shrink-0 text-caption tabular-nums text-tertiary">
        {t["growth.tasks.todayRemaining"].replace("{count}", String(result.buckets.today.length))}
      </span>
    </div>
  );

  return (
    <>
      {(expanded || (preview && preview.width > peekWidth + 24)) && (
        <div
          aria-hidden
          data-tooltip={t["growth.tasks.drawerBackToDiary"]}
          onClick={() => onStateChange(back)}
          className="motion-fade absolute inset-0 z-10 cursor-pointer bg-base/45"
        />
      )}
      <aside
        ref={panel}
        inert={closed}
        aria-label={t["growth.tasks.drawerTitle"]}
        style={{
          width: preview?.width ?? width,
          transform: closed ? "translateX(calc(100% + 24px))" : undefined,
        }}
        className={`absolute inset-y-3 right-3 z-20 min-h-0 rounded-card border border-strong bg-surface ${
          displayExpanded ? "shadow-popover" : "shadow-toast"
        } ${preview ? "select-none" : "transition-[width,transform] duration-base ease-out motion-reduce:transition-none"}`}
      >
        <div
          aria-hidden
          data-tooltip={preview ? undefined : t[narrow ? "growth.tasks.drawerDragClose" : "growth.tasks.drawerDragHint"]}
          className="group/grip absolute -left-2 inset-y-2 z-10 flex w-4 touch-none cursor-ew-resize items-center justify-center"
          onPointerDown={event => {
            if (event.button !== 0 || !event.isPrimary) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = {
              id: event.pointerId, origin: event.clientX, x: event.clientX, time: performance.now(), speed: 0,
            };
          }}
          onPointerMove={move}
          onPointerUp={event => {
            const session = drag.current;
            if (session?.id !== event.pointerId) return;
            const { target } = measure(session, event.clientX);
            stopDrag();
            if (target !== state) onStateChange(target);
          }}
          onLostPointerCapture={stopDrag}
          onPointerCancel={stopDrag}
        >
          <span className={`w-[3px] rounded-pill transition-colors duration-fast ${
            preview ? "h-14 bg-[var(--accent)]" : "h-9 bg-[var(--stroke-strong)] group-hover/grip:bg-[var(--accent)]"
          }`} />
          {preview && (
            <span className={`pointer-events-none absolute whitespace-nowrap rounded-pill border border-line bg-elevated px-3 py-1 text-caption text-secondary shadow-popover ${
              preview.width < 150 ? "right-5" : "left-5"
            }`}>{label}</span>
          )}
        </div>
        <div className="absolute inset-0 overflow-hidden rounded-card">
          <div
            style={{ width: Math.max(0, width - 2) }}
            className="absolute inset-y-0 right-0 p-4"
          >
            {/* Keep the controls and both views on one width when switching modes. */}
            <div className="flex h-full w-full flex-col gap-3">
              <header className={displayExpanded
                ? "grid min-h-8 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2"
                : "flex min-h-8 shrink-0 items-center justify-between gap-2"}>
                {displayExpanded ? (
                  <>
                    <div className="min-w-0 justify-self-start">
                      {drawerSummary}
                    </div>
                    <SegmentedToggle
                      className="w-[clamp(180px,34%,240px)] justify-self-center"
                      value={view}
                      options={[
                        { value: "list", label: t["growth.tasks.view.list"], icon: ListTodo },
                        { value: "calendar", label: t["growth.tasks.view.calendar"], icon: CalendarDays },
                      ]}
                      onChange={changeView}
                    />
                    <div className="justify-self-end">
                      <ToolbarGroup>
                        <Button
                          ref={headerAction}
                          variant="ghost"
                          size="icon-sm"
                          title={t["growth.tasks.drawerBackToDiary"]}
                          onClick={() => onStateChange(back)}
                        >
                          <PanelRightClose size={16} />
                        </Button>
                      </ToolbarGroup>
                    </div>
                  </>
                ) : (
                  <>
                    {drawerSummary}
                    <ToolbarGroup>
                      <Button variant="ghost" size="icon-sm" title={t["growth.tasks.drawerCollapse"]} onClick={() => onStateChange("collapsed")}>
                        <Minimize2 size={16} />
                      </Button>
                      <Button ref={headerAction} variant="ghost" size="icon-sm" title={t["growth.tasks.drawerExpand"]} onClick={() => onStateChange("expanded")}>
                        <Maximize2 size={16} />
                      </Button>
                    </ToolbarGroup>
                  </>
                )}
              </header>
              {taskStatus === "loading" ? (
                <SkeletonRows count={5} className="py-2" />
              ) : taskStatus === "failed" ? (
                <RetryNotice message={t["growth.tasks.loadFailed"]} onRetry={onChanged} />
              ) : (
                <GrowthTaskEntryProvider domains={domains} capabilities={capabilities} onNewTask={onNewTask} onChanged={onChanged}>
                  {/* Preserve view state and scroll offsets, detach effects in hidden views. */}
                  <TaskPane visible={visible && !displayExpanded}>
                    <DeskTasks {...shared} onUpcoming={showUpcoming} />
                  </TaskPane>
                  <TaskPane visible={visible && displayExpanded && view === "list"}>
                    <ListTasks {...shared} domains={domains} capabilities={capabilities} upcomingRequest={upcomingRequest} />
                  </TaskPane>
                  <TaskPane visible={visible && displayExpanded && view === "calendar"}>
                    <CalendarTasks {...shared} onNewTask={onNewTask} />
                  </TaskPane>
                </GrowthTaskEntryProvider>
              )}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
