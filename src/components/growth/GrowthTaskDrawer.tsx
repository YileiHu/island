import { Activity, memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CalendarDays, ListTodo } from "lucide-react";
import DiamondRule from "../DiamondRule";
import { CompassRose } from "../IslandBrand";
import { DISPLAY_TITLE_FONT_FAMILY } from "../../lib/displayTitle";
import { SkeletonRows } from "../Skeleton";
import RetryNotice from "../RetryNotice";
import SegmentedToggle from "../SegmentedToggle";
import { prefersReducedMotion } from "../../lib/motion";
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
import GrowthTaskListView from "./GrowthTaskListView";
import type { computeDeskLayout } from "./taskDrawerLayout";
import styles from "./GrowthTaskDrawer.module.css";
import desk from "../Desk.module.css";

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

const TaskWorkspace = memo(GrowthTaskListView);
const INDEX_SPAN = 208; // Includes the gap to the list.

const TaskViews = memo(function TaskViews({ view, narrow, onChange }: {
  view: DrawerViewMode | null;
  narrow: boolean;
  onChange: (mode: DrawerViewMode) => void;
}) {
  const { t } = useT();
  const foldHint = narrow ? t["growth.tasks.drawerCollapse"] : t["growth.tasks.drawerPeek"];
  const hint = (mode: DrawerViewMode) => {
    if (view === mode) return foldHint;
    if (!view) return t["growth.tasks.drawerExpand"].replace("{view}", t[`growth.tasks.view.${mode}`]);
  };
  return (
    <SegmentedToggle<DrawerViewMode>
      className={styles.views}
      value={view}
      options={[
        { value: "list", label: t["growth.tasks.view.list"], icon: ListTodo, title: hint("list") },
        { value: "calendar", label: t["growth.tasks.view.calendar"], icon: CalendarDays, title: hint("calendar") },
      ]}
      onChange={onChange}
    />
  );
});

/** Foil compass and screws on the binding. */
const PadBinding = memo(function PadBinding() {
  return (
    <div aria-hidden className={styles.binding}>
      <span className={styles.stud} />
      <div className={styles.compass}>
        <DiamondRule inheritColor />
        <CompassRose />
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
  const [pendingView, setPendingView] = useState<DrawerViewMode | null>(null);
  const panel = useRef<HTMLElement>(null);
  const header = useRef<HTMLElement>(null);
  const reveal = useRef<HTMLDivElement>(null);
  const previous = useRef(state);
  const lastOpen = useRef(state);
  const expanded = state === "expanded";
  const closed = state === "collapsed";
  const { exiting } = useAnimatedMount(!closed, "emphasis");
  // Retract only the board. The diary, shade and saved drawer position
  // stay put until a real close command interrupts the switch.
  const switching = active && expanded && pendingView !== null;
  const displayExpanded = (expanded && (!switching || narrow)) || (exiting && lastOpen.current === "expanded");
  const offDesk = closed || (switching && narrow);
  const { gutter, top, peekWidth, fullWidth } = layout;
  const calendar = view === "calendar";
  const travel = narrow ? 0 : Math.max(0, fullWidth - peekWidth);
  const wing = calendar ? travel : INDEX_SPAN;
  const fold = displayExpanded ? 0 : travel;
  const back = expanded && !narrow ? "peek" : "collapsed";

  const selectView = useCallback((next: DrawerViewMode) => {
    setView(next);
    setPendingView(null);
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      /* Keep the in-memory selection. */
    }
  }, []);

  // Wait for the actual edge, including a reversal partway through opening.
  // No transition is created when the desk is hidden or motion is disabled.
  useLayoutEffect(() => {
    if (pendingView === null) return;
    if (!switching) {
      setPendingView(null);
      return;
    }
    const track = narrow ? panel.current : reveal.current;
    const slide = track?.getAnimations().find(animation =>
      animation instanceof CSSTransition && animation.transitionProperty === "transform");
    let current = true;
    const finish = () => {
      if (current) selectView(pendingView);
    };
    if (slide) void slide.finished.then(finish, finish);
    else finish();
    return () => { current = false; };
  }, [pendingView, switching, narrow, selectView]);

  const parked = closed && !exiting;
  const toggleView = useCallback((next: DrawerViewMode) => {
    if (expanded && next === (pendingView ?? view)) {
      onStateChange(back);
      return;
    }
    if (next === view) setPendingView(null); // Pull the original tab back out.
    else if (expanded && !prefersReducedMotion()) setPendingView(next);
    else selectView(next);
    onStateChange("expanded");
  }, [view, pendingView, expanded, back, onStateChange, selectView]);

  const focusView = useCallback(() => {
    const selected = header.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    (selected ?? header.current?.querySelector("button") ?? panel.current)?.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    if (!closed) lastOpen.current = displayExpanded ? "expanded" : "peek";
    const focus = document.activeElement;
    const keepFocus = focus && panel.current?.contains(focus) && !focus.closest("[inert]");
    if (active && !closed && previous.current !== state && !keepFocus) {
      focusView();
    }
    previous.current = state;
  }, [state, active, closed, displayExpanded, focusView]);

  // Menus consume Escape in capture, dialogs and multi-select at document level.
  // Do not take Escape away from the diary when the two panes are side by side.
  useEffect(() => {
    if (closed || !active) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.repeat) return;
      if (document.querySelector('[aria-modal="true"], [data-menu-root]')) return;
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (!panel.current?.contains(target) && target !== document.body) return;
      event.preventDefault();
      if (!switching && (target.matches("input, textarea, select") || target.isContentEditable)) {
        focusView();
      } else {
        onStateChange(back);
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [active, closed, back, onStateChange, focusView, switching]);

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

  return (
    <>
      <div
        aria-hidden
        inert={!expanded}
        data-tooltip={expanded ? t["growth.tasks.drawerBackToDiary"] : undefined}
        onClick={() => onStateChange(back)}
        className={`${styles.shade} absolute inset-0 z-10 bg-overlay/20 ${expanded ? "cursor-pointer" : "pointer-events-none opacity-0"}`}
      />
      <aside
        id={id}
        tabIndex={-1}
        ref={panel}
        inert={closed}
        data-expanded={displayExpanded || undefined}
        data-switching={switching || undefined}
        data-calendar={calendar || undefined}
        data-parked={parked || undefined}
        aria-label={t["growth.tasks.drawerTitle"]}
        style={{
          width: fullWidth,
          "--fold": fold + "px",
          "--peek-width": (narrow ? fullWidth : peekWidth) + "px",
          "--wing": wing + "px",
          "--extend": Math.max(0, travel - INDEX_SPAN) + "px",
          right: gutter,
          top,
          bottom: top + 6,
          // Only the visible part needs to slide off the desk.
          transform: offDesk ? `translateX(calc(${fullWidth - fold + gutter}px + var(--shadow-room)))` : undefined,
        } as CSSProperties}
        className={`${styles.board} pointer-events-none absolute z-20 min-h-0`}
      >
        <div aria-hidden className={styles.edge}>
          <div className={styles.frame}>
            <div className={styles.binding} />
            <div className={`${desk.stock} ${styles.paper} absolute overflow-clip`} />
          </div>
        </div>
        <div ref={reveal} className={styles.reveal}>
          <div className={`${styles.frame} pointer-events-auto`}>
            <PadBinding />
            <div className={`${desk.stock} ${styles.paper} absolute overflow-clip`}>
              <div className={`${styles.content} absolute inset-y-3 right-4 flex min-h-0 flex-col gap-3 [container-type:inline-size]`}>
                <header
                  ref={header}
                  className="flex min-h-8 shrink-0 items-center gap-2"
                  onMouseDown={event => {
                    // Keep the caret in a task draft while pulling a tab.
                    const focus = document.activeElement;
                    if (focus?.matches("input, textarea") && panel.current?.contains(focus) &&
                        event.target instanceof Element && event.target.closest("button")) event.preventDefault();
                  }}
                >
                  <div className={`${styles.summary} flex min-w-0 flex-1 items-center gap-2`}>
                    <h3
                      className="min-w-0 truncate text-section font-semibold tracking-[0.04em] text-primary"
                      style={{ fontFamily: DISPLAY_TITLE_FONT_FAMILY }}
                    >{t["growth.tasks.drawerTitle"]}</h3>
                    <span aria-hidden className={styles.leader} />
                  </div>
                  <TaskViews view={pendingView ?? (displayExpanded ? view : null)} narrow={narrow} onChange={toggleView} />
                </header>
                {taskStatus === "loading" ? (
                  <SkeletonRows count={5} className="py-2" />
                ) : taskStatus === "failed" ? (
                  <RetryNotice message={t["growth.tasks.loadFailed"]} onRetry={onChanged} />
                ) : (
                  <TaskPane visible={active && !parked}>
                    <TaskWorkspace
                      calendar={calendar} expanded={displayExpanded} narrow={narrow}
                      today={result.today} tasks={result.tasks} buckets={result.buckets}
                      domains={domains} capabilities={capabilities} capabilityColors={capabilityColors}
                      onOpenTask={onOpenTask} onDeleteTask={onDeleteTask} onTaskToggled={onTaskToggled}
                      onChanged={onChanged} onRescheduleTask={reschedule} onNewTask={onNewTask}
                    />
                  </TaskPane>
                )}
              </div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
