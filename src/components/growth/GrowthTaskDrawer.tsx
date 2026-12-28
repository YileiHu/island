import { Activity, memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { CalendarDays, ListTodo, Maximize2, Minimize2 } from "lucide-react";
import Button from "../Button";
import DiamondRule from "../DiamondRule";
import { DISPLAY_TITLE_FONT_FAMILY } from "../../lib/displayTitle";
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
import { TaskCount } from "./TodayInk";
import type { computeDeskLayout } from "./taskDrawerLayout";
import styles from "./GrowthTaskDrawer.module.css";
import desk from "./TodayDesk.module.css";

export type GrowthDrawerState = "collapsed" | "peek" | "expanded";
type DrawerViewMode = "list" | "calendar";
const VIEW_STORAGE_KEY = "ui_growth_today_drawer_view";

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
  id: string;
  active: boolean;
  taskStatus: "loading" | "ready" | "failed";
  layout: ReturnType<typeof computeDeskLayout>["tray"];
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
// the pad changes on every move, but none of the list data has changed.
const DeskTasks = memo(GrowthTasksCard);
const ListTasks = memo(GrowthTaskListView);
const CalendarTasks = memo(GrowthTaskCalendarView);

/** A foil compass pressed into the head of the pad. The two screws stay
 * seated on the binding when the user pulls the left edge. */
const PadBinding = memo(function PadBinding() {
  return (
    <div aria-hidden className={styles.binding}>
      <span className={styles.stud} />
      <div className={styles.compass}>
        <DiamondRule inheritColor />
        <svg viewBox="-16 -16 32 32" fill="none" stroke="currentColor" strokeWidth=".85">
          <circle r="10.5" />
          <circle r="8.5" strokeDasharray="1 2.338" />
          {[0, 90, 180, 270].map(angle => (
            <g key={angle} transform={`rotate(${angle})`}>
              <path d="M0-15 3-3 0 0-3-3Z" fill="var(--cloth)" />
              <path d="M0-15 3-3 0 0ZM3-3 8-8 5-2Z" fill="currentColor" stroke="none" />
            </g>
          ))}
          <circle r="1.8" fill="var(--cloth)" />
        </svg>
        <DiamondRule inheritColor mirror />
      </div>
      <span className={styles.stud} />
    </div>
  );
});

function TaskPane({ visible, children }: { visible: boolean; children: ReactNode }) {
  const [visited, setVisited] = useState(visible);
  useLayoutEffect(() => {
    if (visible) setVisited(true);
  }, [visible]);
  if (!visited && !visible) return null;
  return <Activity mode={visible ? "visible" : "hidden"}>{children}</Activity>;
}

export default function GrowthTaskDrawer({
  id, active, taskStatus, layout, narrow, state, onStateChange, result, domains, capabilities,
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
  const lastOpen = useRef(state);
  const expanded = state === "expanded";
  const closed = state === "collapsed";
  const { exiting } = useAnimatedMount(!closed, "base");
  const displayExpanded = expanded || (exiting && lastOpen.current === "expanded");
  const { gutter, top, peekWidth, fullWidth } = layout;
  const inset = displayExpanded || narrow ? top : top + Math.min(12, top - 12);
  const width = displayExpanded || narrow ? fullWidth : peekWidth;
  const back = expanded && !narrow ? "peek" : "collapsed";
  const shade = expanded || (!!preview && preview.width > peekWidth + 24);
  const { mounted: shadeMounted, exiting: shadeExiting } = useAnimatedMount(shade);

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
    if (!closed) lastOpen.current = state;
    if (active && !closed && previous.current !== state) {
      (headerAction.current ?? panel.current)?.focus({ preventScroll: true });
    }
    previous.current = state;
    return () => window.clearTimeout(pause.current);
  }, [state, active, closed, fullWidth, peekWidth, gutter, stopDrag]);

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
        (headerAction.current ?? panel.current)?.focus({ preventScroll: true });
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
  const remaining = result.buckets.today.length;
  const [beforeCount, afterCount] = t["growth.tasks.todayRemaining"].split("{count}");
  const drawerSummary = (
    <div className={`${styles.summary} flex min-w-0 flex-1 items-center gap-2`}>
      <h3
        className="min-w-0 truncate text-section font-semibold tracking-[0.04em] text-primary"
        style={{ fontFamily: DISPLAY_TITLE_FONT_FAMILY }}
      >{t["growth.tasks.drawerTitle"]}</h3>
      <span aria-hidden className={styles.leader} />
      <span hidden={taskStatus !== "ready"} aria-live="polite" aria-atomic="true" className="min-w-0 truncate py-1 text-caption text-tertiary">
        {beforeCount}<TaskCount key={remaining} count={remaining} total />{afterCount}
      </span>
    </div>
  );

  return (
    <>
      {shadeMounted && (
        <div
          aria-hidden
          inert={shadeExiting}
          data-tooltip={t["growth.tasks.drawerBackToDiary"]}
          onClick={() => onStateChange(back)}
          className={`${shadeExiting ? "motion-exit" : "motion-overlay"} absolute inset-0 z-10 cursor-pointer bg-overlay/20`}
        />
      )}
      <aside
        id={id}
        tabIndex={-1}
        ref={panel}
        inert={closed}
        data-expanded={displayExpanded || undefined}
        aria-label={t["growth.tasks.drawerTitle"]}
        style={{
          right: gutter,
          top: inset,
          bottom: inset + 6,
          width: preview?.width ?? width,
          transform: closed ? `translateX(calc(100% + ${gutter + 12}px))` : undefined,
          visibility: closed && !exiting ? "hidden" : undefined,
        }}
        className={`${styles.board} absolute z-20 min-h-0 rounded-card border border-strong bg-surface ${
          preview ? "select-none" : "transition-[width,transform,top,bottom,right] duration-base ease-out motion-reduce:transition-none"
        }`}
      >
        <PadBinding />
        <div
          aria-hidden
          data-tooltip={preview ? undefined : t[narrow ? "growth.tasks.drawerDragClose" : "growth.tasks.drawerDragHint"]}
          className={`${styles.grip} absolute inset-y-2 z-10 flex touch-none cursor-ew-resize items-center justify-center`}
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
          <span className={styles.handle} data-pulled={preview ? "" : undefined} />
          {preview && (
            <span className={`pointer-events-none absolute whitespace-nowrap rounded-pill border border-line bg-elevated px-3 py-1 text-caption text-secondary shadow-popover ${
              preview.width < 150 ? "right-8" : "left-8"
            }`}>{label}</span>
          )}
        </div>
        <div className={`${desk.stock} ${styles.paper} absolute overflow-hidden`}>
          <div
            // Clip during a drag, preserving the line width between the two paper edges.
            style={{ width: `max(0px, ${width - 2}px - 2 * var(--sheet-inset))` }}
            className="absolute inset-y-0 right-0 px-4 py-3 [container-type:inline-size]"
          >
            {/* Keep the controls and both views on one width when switching modes. */}
            <div className="flex h-full w-full flex-col gap-3">
              <header className={displayExpanded
                ? `${styles.expandedHeader} grid min-h-8 shrink-0 items-center gap-2`
                : "flex min-h-8 shrink-0 items-center justify-between gap-2"}>
                {drawerSummary}
                {displayExpanded && (
                  <SegmentedToggle
                    className={`${styles.views} w-[clamp(208px,34%,240px)] max-w-full justify-self-center`}
                    value={view}
                    options={[
                      { value: "list", label: t["growth.tasks.view.list"], icon: ListTodo },
                      { value: "calendar", label: t["growth.tasks.view.calendar"], icon: CalendarDays },
                    ]}
                    onChange={changeView}
                  />
                )}
                {!narrow && (
                  <div className="justify-self-end">
                    <ToolbarGroup>
                      <Button ref={headerAction} variant="ghost" size="icon-sm"
                        title={t[displayExpanded ? "growth.tasks.drawerBackToDiary" : "growth.tasks.drawerExpand"]}
                        onClick={() => onStateChange(displayExpanded ? "peek" : "expanded")}>
                        {displayExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                      </Button>
                    </ToolbarGroup>
                  </div>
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
