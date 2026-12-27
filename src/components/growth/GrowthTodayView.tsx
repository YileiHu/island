import { useDelayedLoading } from "../../lib/useTidePhase";
import { queryToday } from "../../lib/objectViews";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, ListTodo, Lock, NotebookPen, Star, Sunrise, Sunset, Trash2 } from "lucide-react";
import Button from "../Button";
import { ToolbarGroup } from "../ToolbarControls";
import ConfirmDialog from "../ConfirmDialog";
import DiaryRenameModal from "../DiaryRenameModal";
import { RenameButton } from "../RenameModal";
import EmptyState from "../EmptyState";
import { SkeletonRows } from "../Skeleton";
import TideLoader from "../TideLoader";
import { useToolbarContribution, type ToolbarContribution } from "../toolbar/ToolbarProvider";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { normalizePath, noteDocId } from "../../lib/workspace/types";
import { dateKey, dateLabel } from "../../lib/dates";
import { clearDiaryArchiveCache } from "../../lib/diaryCache";
import { useElementSize } from "../useElementSize";
import { seasonTitleStyle } from "../../lib/displayTitle";
import DisplayTitle from "../DisplayTitle";
import DiamondRule from "../DiamondRule";
import type {
  GrowthCapability,
  GrowthDomain,
  GrowthSeason,
  GrowthTask,
  GrowthTasksPayload,
} from "../../shared/models";
import type { PaletteColor } from "../../lib/colors";
import type { GrowthTaskDefaults } from "./types";
import GrowthTaskDrawer, {
  computeDrawerPeekWidth,
  type GrowthDrawerState,
} from "./GrowthTaskDrawer";
import { GrowthDiaryVaultEmpty } from "./GrowthDiaryVault";
import { useGrowth } from "./GrowthProvider";
import { useDiaryVault } from "../../lib/diaryVault";
import useDiaryMarks from "../../lib/useDiaryMarks";
import useDiaryNames from "../../lib/useDiaryNames";

const NoteEditor = lazy(() => import("../editor/NoteEditor"));

const DRAWER_STATE_KEY = "ui_growth_today_drawer_state";

function readInitialDrawerState(): "collapsed" | "peek" {
  try {
    const saved = localStorage.getItem(DRAWER_STATE_KEY);
    if (saved === "collapsed" || saved === "peek") return saved;
  } catch {
    /* ignore storage errors */
  }
  return "peek";
}

interface Props {
  active: boolean;
  tasks: GrowthTasksPayload;
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
  capabilityColors: Map<number, PaletteColor>;
  seasons: GrowthSeason[];
  onOpenTask: (task: GrowthTask) => void;
  onNewTask: (defaults?: GrowthTaskDefaults) => void;
  onDeleteTask: (task: GrowthTask) => void;
  onTaskToggled: (task: GrowthTask, action: "completed" | "reopened") => void;
  onChanged: () => void;
}

/**
 * Today's diary desk paired with a floating, edge-draggable task drawer.
 * This is the app's home page; past entries live in the separate diary archive.
 */
export default function GrowthTodayView({
  active,
  tasks,
  domains,
  capabilities,
  capabilityColors,
  seasons,
  onOpenTask,
  onNewTask,
  onDeleteTask,
  onTaskToggled,
  onChanged,
}: Props) {
  const { t, lang } = useT();
  const showToast = useToast();
  const workspace = useWorkspace();
  const { quickCapture, taskStatus } = useGrowth();
  const vault = useDiaryVault();
  const { settingsReady, vaultPath, vaultLock, diaryReady, locked } = vault;
  const [sizeRef, size] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const now = new Date();
  const today = dateKey(now);
  const SunIcon = now.getHours() < 12 ? Sunrise : Sunset;
  const dayKey = JSON.stringify([normalizePath(vaultPath), today]);
  const [entry, setEntry] = useState<{ key: string; path: string } | null>(null);
  const todayPath =
    diaryReady && !vaultLock.isLocked(vaultPath) && entry?.key === dayKey ? entry.path : null;
  const [loaded, setLoaded] = useState(false);
  const [todayError, setTodayError] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const { starred, toggle: toggleStar, setStar } = useDiaryMarks(vaultPath, diaryReady);
  const { names, setName } = useDiaryNames(vaultPath, diaryReady);
  const [renamePath, setRenamePath] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [resting, setResting] = useState(readInitialDrawerState);
  const [expanded, setExpanded] = useState(false);
  const taskButton = useRef<HTMLButtonElement>(null);
  const editorFocus = useRef<HTMLElement | null>(null);
  const diaryName = diaryReady && todayPath ? names.get(today) ?? "" : "";
  const narrow = size.width > 0 && size.width < 880;
  const drawerState: GrowthDrawerState = expanded ? "expanded" : narrow ? "collapsed" : resting;
  const result = useMemo(() => queryToday(seasons, tasks, today), [seasons, tasks, today]);
  const remaining = result.buckets.today.length;
  const overdue = result.buckets.overdue.length;
  const taskHint = taskStatus !== "ready" ? t["growth.tasks.drawerTitle"] : t["growth.tasks.drawerTabHint"]
    .replace("{count}", String(remaining))
    .replace("{overdue}", String(overdue));

  const updateDrawerState = useCallback((next: GrowthDrawerState) => {
    setExpanded(next === "expanded");
    if (!narrow && next !== "expanded") {
      setResting(next);
      try {
        localStorage.setItem(DRAWER_STATE_KEY, next);
      } catch {
        /* The current session still remembers the layout. */
      }
    }
    if (next === "collapsed" || (expanded && next === "peek")) {
      requestAnimationFrame(() => {
        const target = editorFocus.current;
        if (target?.isConnected && !target.closest("[inert]")) target.focus({ preventScroll: true });
        else taskButton.current?.focus({ preventScroll: true });
      });
    }
  }, [expanded, narrow]);

  const openDrawer = useCallback(() => {
    updateDrawerState(narrow ? "expanded" : "peek");
  }, [narrow, updateDrawerState]);

  useEffect(() => {
    if (active && quickCapture && drawerState === "collapsed") openDrawer();
  }, [active, quickCapture, drawerState, openDrawer]);

  useEffect(() => {
    setRenamePath(null);
    setConfirmDelete(false);
  }, [active, diaryReady, todayPath, vaultPath, today]);

  const refresh = useCallback(() => setRefreshTick((value) => value + 1), []);

  const todayTab = useMemo(
    () =>
      todayPath
        ? workspace.state.tabs.find(
            (tab) => tab.kind === "note" && normalizePath(tab.path) === normalizePath(todayPath),
          ) ?? null
        : null,
    [todayPath, workspace.state.tabs],
  );

  useEffect(() => {
    if (!settingsReady || !active) return;
    if (!diaryReady) {
      setEntry(null);
      setLoaded(false);
      return;
    }
    let cancelled = false;
    window.desktop
      .getDiaryToday(today)
      .then((result) => {
        if (cancelled) return;
        setEntry(result.path ? { key: dayKey, path: result.path } : null);
        setTodayError(false);
      })
      .catch(() => {
        if (cancelled) return;
        setEntry(null);
        setTodayError(true);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [settingsReady, diaryReady, vaultPath, today, active, refreshTick, dayKey, vaultLock.epoch]);

  // The home page should not flash the "no entry today" state before the
  // first read lands; the skeleton itself only appears if the read is slow.
  const todayPending = active && (!settingsReady || (diaryReady && !loaded && !todayError));
  const showSkeleton = useDelayedLoading(todayPending);

  useEffect(() => {
    if (!vaultPath) return;
    return window.desktop.onVaultUpdated((sourceId) => {
      if (sourceId === "diary") refresh();
    });
  }, [vaultPath, refresh]);

  useEffect(() => {
    if (!locked) return;
    setEntry(null);
  }, [locked, vaultLock.epoch]);

  const createToday = useCallback(async () => {
    if (!vaultPath) return;
    try {
      await window.desktop.openOrCreateDiary(today);
      refresh();
    } catch {
      showToast(t["common.saveFailed"], "error");
    }
  }, [vaultPath, today, refresh, showToast, t]);

  const startToday = useCallback(() => {
    void createToday();
  }, [createToday]);

  const confirmDeleteToday = useCallback(async () => {
    if (!todayPath) return;
    const targetPath = todayPath;
    try {
      const result = await window.desktop.trashFile(targetPath);
      if (!result.success) {
        throw new Error(result.error ?? "");
      }
      // A tab pointed at the file would save it back into existence.
      workspace.invalidateDocs([noteDocId(targetPath)]);
      setEntry(null);
      if (vaultPath) clearDiaryArchiveCache(vaultPath);
      showToast(t["vault.trashed"]);
      // Stars and display names are keyed by date; drop both so recreating the
      // same day later does not resurrect old metadata.
      void setStar(today, false);
      void setName(today, "");
      refresh();
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      showToast(
        detail ? t["vault.deleteFailed"].replace("{error}", detail) : t["common.deleteFailed"],
        "error",
      );
      throw new Error("delete failed");
    }
  }, [todayPath, today, vaultPath, workspace, showToast, t, setStar, setName, refresh]);

  const canWrite = Boolean(diaryReady && todayPath && !todayTab);
  const starLabel = starred.has(today) ? t["growth.diary.starRemove"] : t["growth.diary.starAdd"];
  const toolbar = useMemo<ToolbarContribution>(
    () => ({
      trailing: drawerState === "collapsed" ? (
        <Button ref={taskButton} variant="ghost" size="xs" title={taskHint} aria-label={taskHint} onClick={openDrawer}>
          <ListTodo size={16} />
          {t["growth.tasks.drawerTitle"]}
          {taskStatus === "ready" && <span className="tabular-nums text-[var(--accent-text)]">{remaining}</span>}
          {overdue > 0 && <span aria-hidden className="size-1.5 rounded-full bg-attention" />}
        </Button>
      ) : undefined,
      actions:
        diaryReady && vaultPath ? (
          <ToolbarGroup>
            {todayPath && (
              <Button
                variant="ghost"
                size="icon-sm"
                title={t["growth.diary.deleteToday"]}
                aria-label={t["growth.diary.deleteToday"]}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={16} />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon-sm"
              title={t["growth.diary.lock"]}
              aria-label={t["growth.diary.lock"]}
              onClick={() => {
                void vaultLock.lock(vaultPath).catch(() => {
                  showToast(t["common.actionFailed"], "error");
                });
              }}
            >
              <Lock size={16} />
            </Button>
          </ToolbarGroup>
        ) : undefined,
    }),
    [vaultPath, diaryReady, vaultLock, showToast, t, todayPath, drawerState, taskStatus, taskHint, remaining, overdue, openDrawer],
  );
  useToolbarContribution("growth:today-actions", toolbar);

  const renderTodayLeft = () => {
    if (!settingsReady || (diaryReady && !loaded)) {
      return showSkeleton ? (
        <SkeletonRows count={7} className="p-2" />
      ) : (
        <div className="h-full" aria-busy="true" />
      );
    }
    if (!diaryReady) {
      return (
        <GrowthDiaryVaultEmpty
          vault={vault}
          lockedMessage={{
            title: t["growth.diary.todayLockedTitle"],
            description: t["growth.diary.todayLockedHint"],
            action: t["growth.diary.unlockToday"],
          }}
          onUnlock={() => vaultLock.requestUnlock(vaultPath, refresh)}
        />
      );
    }
    if (todayError) {
      return (
        <EmptyState
          size="module"
          fill
          icon={<NotebookPen size={32} className="text-faint" />}
          title={t["growth.diary.loadFailed"]}
          cta={{ label: t["growth.diary.retry"], onClick: refresh }}
        />
      );
    }
    if (!todayPath) {
      return (
        <EmptyState
          size="module"
          fill
          icon={<NotebookPen size={32} className="text-faint" />}
          title={t["growth.diary.todayEmptyTitle"]}
          description={t["growth.diary.todayEmptyHint"]}
          cta={{ label: t["growth.diary.startToday"], onClick: startToday }}
        />
      );
    }
    if (todayTab) {
      return (
        <EmptyState
          size="module"
          fill
          icon={<BookOpen size={32} className="text-faint" />}
          title={t["growth.diary.openTabNotice"]}
          cta={{
            label: t["growth.diary.activateTab"],
            onClick: () => workspace.activateDoc(todayTab.id),
          }}
        />
      );
    }
    return (
      <Suspense fallback={<TideLoader className="h-full" label={t["loading.diary"]} />}>
        <NoteEditor
          key={todayPath}
          vaultPath={vaultPath}
          notePath={todayPath}
          title={today}
          focused
          toolbarScope="growth:diary-editor"
          embedded
          isDiary
          initialMode="edit"
          onNoteGone={() => {
            setEntry(null);
            refresh();
          }}
          onOpenNoteLink={() => {
            showToast(t["editor.diaryLinksUnsupported"], "error");
          }}
        />
      </Suspense>
    );
  };

  // Reserve space for the floating drawer when docked in peek so the diary
  // stays unobstructed; keep the same reserve when expanded so the editor does
  // not reflow beneath the sliding drawer.
  const peekWidth = computeDrawerPeekWidth(size.width);
  const deskRightReserve = !narrow && resting === "peek" ? peekWidth + 24 : 0;

  // Center across the full pane. The first track still reserves room for the date.
  const centerPrompt = settingsReady && (!diaryReady || (loaded && !canWrite));
  const date = dateLabel(today, lang, {
    year: "numeric",
    weekday: "long",
    ...(diaryName ? { month: "long", day: "numeric" } : {}),
  });
  const title = diaryName || dateLabel(today, lang, { month: "long", day: "numeric" });

  // Keep the editor mounted across drawer detent changes.
  return (
    <div ref={sizeRef} className="relative flex h-full min-h-0 flex-col overflow-hidden">
      <div
        data-page-scroll=""
        inert={expanded}
        onFocusCapture={(event) => {
          if (event.target.isContentEditable) editorFocus.current = event.target;
        }}
        style={{
          paddingRight: `${deskRightReserve}px`,
        }}
        className="flex min-h-0 flex-1 transition-[padding-right] duration-base ease-out motion-reduce:transition-none"
      >
        <section
          className={`min-h-0 min-w-0 flex-1 ${
            centerPrompt
              ? "grid grid-cols-1 grid-rows-[minmax(min-content,1fr)_auto_minmax(0,1fr)] overflow-y-auto"
              : "flex flex-col"
          }`}
        >
          <header className="mx-auto w-full max-w-[var(--content-width)] shrink-0 px-[clamp(20px,6%,44px)] pb-1 pt-7">
            <div className="flex min-h-7 items-center gap-3 text-[var(--accent-text)]">
              <time
                dateTime={today}
                className="inline-flex min-w-0 items-center gap-2 text-control font-semibold tabular-nums tracking-wide"
                style={seasonTitleStyle}
              >
                <SunIcon aria-hidden className="shrink-0" size={16} strokeWidth={1.6} />
                {date}
              </time>
              <DiamondRule mirror />
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <DisplayTitle
                as="h2"
                tier="l"
                glowColor="var(--accent-muted)"
                className="min-w-0 truncate py-1 text-primary"
                title={title}
              >
                {title}
              </DisplayTitle>
              {diaryReady && todayPath && (
                <div className="flex shrink-0 items-center gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    active={starred.has(today)}
                    aria-pressed={starred.has(today)}
                    title={starLabel}
                    aria-label={starLabel}
                    onClick={() => void toggleStar(today)}
                  >
                    <Star size={14} fill={starred.has(today) ? "currentColor" : "none"} />
                  </Button>
                  <RenameButton onClick={() => setRenamePath(todayPath)} />
                </div>
              )}
            </div>
          </header>
          <div
            className={`flex flex-col ${
              centerPrompt
                ? "px-4 py-5"
                : canWrite
                  ? "min-h-0 flex-1"
                  : "min-h-0 flex-1 overflow-y-auto py-4"
            }`}
          >
            {renderTodayLeft()}
          </div>
        </section>
      </div>

      <GrowthTaskDrawer
        active={active}
        taskStatus={taskStatus}
        containerWidth={size.width}
        narrow={narrow}
        state={drawerState}
        onStateChange={updateDrawerState}
        result={result}
        domains={domains}
        capabilities={capabilities}
        capabilityColors={capabilityColors}
        onOpenTask={onOpenTask}
        onNewTask={onNewTask}
        onDeleteTask={onDeleteTask}
        onTaskToggled={onTaskToggled}
        onChanged={onChanged}
      />

      {diaryReady && (
        <DiaryRenameModal
          open={active && renamePath !== null && renamePath === todayPath}
          name={diaryName}
          onSave={(name) => setName(today, name)}
          onClose={() => setRenamePath(null)}
        />
      )}
      <ConfirmDialog
        open={active && diaryReady && confirmDelete && todayPath !== null}
        message={t["growth.diary.deleteConfirm"].replace("{name}", diaryName || today)}
        confirmLabel={t["menu.moveToTrash"]}
        onConfirm={confirmDeleteToday}
        onClose={() => setConfirmDelete(false)}
      />
    </div>
  );
}
