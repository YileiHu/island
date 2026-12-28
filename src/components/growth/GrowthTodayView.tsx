import { useDelayedLoading } from "../../lib/useTidePhase";
import { queryToday } from "../../lib/objectViews";
import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, ListTodo, Lock, NotebookPen, PanelRightClose, Sunrise, Sunset, Trash2 } from "lucide-react";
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
import { useSettings } from "../../lib/settings";
import { useToast } from "../../lib/toast";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { normalizePath, noteDocId } from "../../lib/workspace/types";
import { TabSession, TabSessionContext, flushSession } from "../../lib/workspace/sessions";
import { dateKey, dateLabel, parseDateKey } from "../../lib/dates";
import { clearDiaryArchiveCache } from "../../lib/diaryCache";
import { useElementSize } from "../useElementSize";
import { DISPLAY_TITLE_FONT_FAMILY } from "../../lib/displayTitle";
import DisplayTitle from "../DisplayTitle";
import { DeskDetails, DiaryWatermark, InkCircle, InkUnderline } from "./TodayInk";
import type {
  DiaryEntrySummary,
  GrowthCapability,
  GrowthDomain,
  GrowthSeason,
  GrowthTask,
  GrowthTasksPayload,
} from "../../shared/models";
import type { PaletteColor } from "../../lib/colors";
import type { GrowthTaskDefaults } from "./types";
import GrowthTaskDrawer, { type GrowthDrawerState } from "./GrowthTaskDrawer";
import { computeDeskLayout } from "./taskDrawerLayout";
import { GrowthDiaryVaultEmpty } from "./GrowthDiaryVault";
import GrowthDiaryArchive from "./GrowthDiaryArchive";
import useDiaryAdjacent from "../../lib/useDiaryAdjacent";
import TodayDiaryBook, { DiaryBookmark } from "./TodayDiaryBook";
import { useGrowth } from "./GrowthProvider";
import { useDiaryVault } from "../../lib/diaryVault";
import useDiaryMarks from "../../lib/useDiaryMarks";
import useDiaryNames from "../../lib/useDiaryNames";
import desk from "./TodayDesk.module.css";
import book from "./TodayDiaryBook.module.css";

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

interface Leaf {
  date: string | null; // null follows the local day, including across midnight.
  edit: boolean;
  index: boolean;
  turn?: "back" | "forward";
}

const TODAY: Leaf = { date: null, index: false, edit: true };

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
  const { values } = useSettings();
  const showToast = useToast();
  const workspace = useWorkspace();
  const { quickCapture, taskStatus, journalRequest, setJournalRequest } = useGrowth();
  const vault = useDiaryVault();
  const { settingsReady, vaultPath, vaultLock } = vault;
  // The lock event can precede the refreshed vault snapshot. Remove all
  // private views immediately, including the title and the bookmark.
  const locked = vault.locked || (vault.diaryReady && vaultLock.isLocked(vaultPath));
  const diaryReady = vault.diaryReady && !locked;
  const [sizeRef, size] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const now = new Date();
  const today = dateKey(now);
  const [leaf, setLeaf] = useState<Leaf>(TODAY);
  const day = diaryReady && leaf.date ? leaf.date : today;
  const isToday = day === today;
  const inIndex = diaryReady && leaf.index;
  const SunIcon = isToday ? (now.getHours() < 12 ? Sunrise : Sunset) : BookOpen;
  const dayKey = JSON.stringify([normalizePath(vaultPath), day]);
  const [entry, setEntry] = useState<{ key: string; path: string | null; error?: boolean } | null>(null);
  const loaded = entry?.key === dayKey;
  const entryPath = diaryReady && loaded ? entry.path : null;
  const loadError = loaded && entry.error;
  const adjacent = useDiaryAdjacent(diaryReady && active && !inIndex ? vaultPath : "", day);
  const session = useMemo(() => new TabSession(), [dayKey, entryPath]);
  const indexButton = useRef<HTMLButtonElement>(null);
  const turnRequest = useRef(0);
  const [refreshTick, setRefreshTick] = useState(0);
  const marks = useDiaryMarks(vaultPath, diaryReady);
  const { starred, toggle: toggleStar, setStar } = marks;
  const titles = useDiaryNames(vaultPath, diaryReady);
  const { names, setName } = titles;
  const [renamePath, setRenamePath] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [resting, setResting] = useState(readInitialDrawerState);
  const [expanded, setExpanded] = useState(false);
  const [islandStrength, setIslandStrength] = useState(0);
  // Leave room for the entire panorama, then fade it as writing reaches the foot.
  const measureFooter = useCallback((space: number) => {
    setIslandStrength(Math.min(1, Math.max(0, (space - 120) / 140)));
  }, []);
  const taskButton = useRef<HTMLButtonElement>(null);
  const drawerId = useId();
  const editorFocus = useRef<HTMLElement | null>(null);
  const diaryName = diaryReady && entryPath ? names.get(day) ?? "" : "";
  const bound = locked || diaryReady;
  const { narrow, page, penWidth, tray } = computeDeskLayout(
    size.width, size.height, resting, bound && values.background_decoration !== "off",
  );
  const drawerState: GrowthDrawerState = expanded ? "expanded" : narrow ? "collapsed" : resting;
  const result = useMemo(() => queryToday(seasons, tasks, today), [seasons, tasks, today]);
  const remaining = result.buckets.today.length;
  const overdue = result.buckets.overdue.length;
  const drawerOpen = drawerState !== "collapsed";
  const taskHint = drawerOpen ? t["growth.tasks.drawerCollapse"]
    : taskStatus !== "ready" ? t["growth.tasks.drawerTitle"]
    : t["growth.tasks.drawerTabHint"].replace("{count}", String(remaining)).replace("{overdue}", String(overdue));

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
  }, [active, diaryReady, entryPath, dayKey, inIndex]);

  const refresh = useCallback(() => setRefreshTick((value) => value + 1), []);
  const unlock = () => vaultLock.requestUnlock(vaultPath, { onUnlocked: refresh, formClassName: book.unlockNote });
  const lock = useCallback(async () => {
    if (await flushSession(session)) {
      await vaultLock.lock(vaultPath).catch(() => showToast(t["common.actionFailed"], "error"));
    }
  }, [session, vaultLock, vaultPath, showToast, t]);

  // The directory replaces the writing surface. Flush even an active block
  // before leaving, and discard stale requests if another turn or lock wins.
  useLayoutEffect(() => {
    if (!diaryReady) {
      if (vaultPath) clearDiaryArchiveCache(vaultPath);
      setLeaf(TODAY);
      setEntry(null);
      editorFocus.current = null;
    }
    return () => { turnRequest.current++; };
  }, [diaryReady, vaultPath, active, dayKey]);

  const turnTo = useCallback(async (date: string | null, index = false, edit = false) => {
    const request = ++turnRequest.current;
    if (!diaryReady || !await flushSession(session) || request !== turnRequest.current) return;
    const target = date ?? today;
    const same = target === day;
    if (same && index === inIndex && !edit) return;
    setLeaf({
      date: target === today ? null : target,
      index,
      edit: edit || target === today || (same && leaf.edit),
      turn: index || (!inIndex && target < day) ? "back" : "forward",
    });
    if (!same || edit) setEntry(null);
    if (edit) refresh();
    editorFocus.current = null;
  }, [day, diaryReady, inIndex, leaf.edit, refresh, session, today]);

  const followRequest = useEffectEvent(() => {
    if (!journalRequest) return;
    setJournalRequest(null);
    setExpanded(false);
    void turnTo(journalRequest.date, journalRequest.index);
  });
  useEffect(() => {
    if (active && settingsReady && journalRequest) followRequest();
  }, [active, settingsReady, journalRequest]);

  useLayoutEffect(() => {
    if (leaf.turn && !inIndex) indexButton.current?.focus({ preventScroll: true });
  }, [leaf, inIndex]);

  const entryTab = useMemo(
    () =>
      entryPath
        ? workspace.state.tabs.find(
            (tab) => tab.kind === "note" && normalizePath(tab.path) === normalizePath(entryPath),
          ) ?? null
        : null,
    [entryPath, workspace.state.tabs],
  );

  useEffect(() => {
    if (!active || !diaryReady || inIndex) return;
    let cancelled = false;
    window.desktop.getDiaryToday(day)
      .then(({ path }) => {
        if (!cancelled) setEntry({ key: dayKey, path });
      })
      .catch(() => {
        if (!cancelled) setEntry(old => old?.key === dayKey && old.path
          ? old : { key: dayKey, path: null, error: true });
      });
    return () => { cancelled = true; };
  }, [active, diaryReady, day, dayKey, inIndex, refreshTick, vaultLock.epoch]);

  const entryPending = active && !inIndex && (!settingsReady || (diaryReady && !loaded));
  const showSkeleton = useDelayedLoading(entryPending);

  useEffect(() => {
    if (!vaultPath) return;
    return window.desktop.onVaultUpdated((sourceId) => {
      if (sourceId === "diary") {
        clearDiaryArchiveCache(vaultPath);
        refresh();
      }
    });
  }, [vaultPath, refresh]);

  const startEntry = async () => {
    if (!diaryReady) return;
    const request = ++turnRequest.current;
    try {
      await window.desktop.openOrCreateDiary(day);
      if (request === turnRequest.current) await turnTo(day, false, true);
    } catch {
      showToast(t["common.saveFailed"], "error");
    }
  };

  const trashEntry = async ({ date, path }: Pick<DiaryEntrySummary, "path" | "date">) => {
    const id = noteDocId(path);
    if (!await flushSession(session) || !await workspace.flushTab(id)) throw new Error("save failed");
    try {
      const result = await window.desktop.trashFile(path);
      if (!result.success) {
        throw new Error(result.error ?? "");
      }
      // A tab pointed at the file would save it back into existence.
      workspace.invalidateDocs([id]);
      if (date === day) {
        setEntry(null);
        if (!isToday) setLeaf(previous => ({ ...previous, date: null, edit: true }));
      }
      clearDiaryArchiveCache(vaultPath);
      showToast(t["vault.trashed"]);
      // Stars and display names are keyed by date; drop both so recreating the
      // same day later does not resurrect old metadata.
      void setStar(date, false);
      void setName(date, "");
      refresh();
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      showToast(
        detail ? t["vault.deleteFailed"].replace("{error}", detail) : t["common.deleteFailed"],
        "error",
      );
      throw new Error("delete failed");
    }
  };

  const canWrite = Boolean(diaryReady && !inIndex && entryPath && !entryTab);
  const starLabel = starred.has(day) ? t["growth.diary.starRemove"] : t["growth.diary.starAdd"];
  const toolbar = useMemo<ToolbarContribution>(
    () => ({
      trailing: (
        <Button
          ref={taskButton}
          variant="primary"
          size="xs"
          title={taskHint}
          aria-label={taskHint}
          aria-expanded={drawerOpen}
          aria-controls={drawerId}
          onClick={() => drawerOpen ? updateDrawerState("collapsed") : openDrawer()}
        >
          {drawerOpen ? <PanelRightClose size={16} /> : <ListTodo size={16} />}
          {t["growth.tasks.drawerTitle"]}
          {taskStatus === "ready" && <span className="tabular-nums">{remaining}</span>}
          {overdue > 0 && <span aria-hidden className="size-1.5 rounded-full bg-attention" />}
        </Button>
      ),
      actions:
        diaryReady && vaultPath ? (
          <ToolbarGroup>
            {!inIndex && entryPath && (
              <Button
                variant="ghost"
                size="icon-sm"
                title={t["growth.diary.deleteEntry"]}
                aria-label={t["growth.diary.deleteEntry"]}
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
              onClick={lock}
            >
              <Lock size={16} />
            </Button>
          </ToolbarGroup>
        ) : undefined,
    }),
    [vaultPath, diaryReady, lock, t, inIndex, entryPath, drawerOpen, drawerId, taskStatus, taskHint, remaining, overdue, openDrawer, updateDrawerState],
  );
  useToolbarContribution("growth:today-actions", toolbar);

  const renderLeaf = () => {
    if (!settingsReady || (diaryReady && !loaded)) {
      return showSkeleton ? (
        <SkeletonRows count={7} className="p-2" />
      ) : (
        <div className="h-full" aria-busy="true" />
      );
    }
    if (!diaryReady) {
      return <GrowthDiaryVaultEmpty vault={vault} onUnlock={unlock} />;
    }
    if (loadError) {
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
    if (!entryPath) {
      return (
        <EmptyState
          size="module"
          fill
          icon={<NotebookPen size={32} className="text-faint" />}
          title={isToday ? t["growth.diary.todayEmptyTitle"] : t["growth.diary.dayEmpty"]}
          description={t["growth.diary.todayEmptyHint"]}
          cta={{ label: t["growth.diary.startToday"], onClick: startEntry }}
        />
      );
    }
    if (entryTab) {
      return (
        <EmptyState
          size="module"
          fill
          icon={<BookOpen size={32} className="text-faint" />}
          title={t["growth.diary.openTabNotice"]}
          cta={{
            label: t["growth.diary.activateTab"],
            onClick: () => workspace.activateDoc(entryTab.id),
          }}
        />
      );
    }
    return (
      <Suspense fallback={<TideLoader className="h-full" label={t["loading.diary"]} />}>
        <NoteEditor
          key={entryPath}
          vaultPath={vaultPath}
          notePath={entryPath}
          title={day}
          focused={active && !expanded}
          toolbarScope="growth:diary-editor"
          embedded
          onBottomSpaceChange={measureFooter}
          isDiary
          initialMode={leaf.edit ? "edit" : "read"}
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

  // Center across the full pane. The first track still reserves room for the date.
  const centerPrompt = !inIndex && settingsReady && (!diaryReady || (loaded && !canWrite));
  // When the diary has a name, its circled day moves up to the dateline.
  const parts = new Intl.DateTimeFormat(lang, {
    month: "long", day: "numeric",
    ...(diaryName ? { year: "numeric", weekday: "long" } as const : {}),
  }).formatToParts(parseDateKey(day) ?? now);
  const markedDate = parts.map(({ type, value }) => type === "day" ? (
    <span key={day} className={desk.day}>{value}<InkCircle className={desk.dayMark} /></span>
  ) : value);
  const title = diaryName || parts.map(part => part.value).join("");

  // Keep the editor mounted across drawer detent changes.
  return (
    <div ref={sizeRef} className={`${desk.desk} relative flex h-full min-h-0 flex-col overflow-hidden`}>
      <div
        data-page-scroll=""
        inert={expanded}
        onFocusCapture={(event) => {
          if (event.target.isContentEditable) editorFocus.current = event.target;
        }}
        style={page}
        className="relative flex min-h-0 flex-1 [container-type:size] transition-transform duration-base ease-out motion-reduce:transition-none"
      >
        <TodayDiaryBook
          today={today}
          locked={locked}
          bound={bound}
          penWidth={penWidth}
          centerPrompt={centerPrompt}
          inIndex={inIndex}
          onTurnIndex={() => void turnTo(day, !inIndex)}
          onUnlock={unlock}
          onLock={lock}
        >
          {leaf.turn && (
            <span key={inIndex ? "index" : day} aria-hidden className={desk.turn} data-turn={leaf.turn}>
              <span className={desk.stock} />
            </span>
          )}
          {inIndex ? (
            <GrowthDiaryArchive
              key={dayKey}
              active={active && !expanded}
              vaultPath={vaultPath}
              currentDate={day}
              version={refreshTick}
              onTrash={trashEntry}
              marks={marks}
              titles={titles}
              tasks={tasks}
              onOpenTask={onOpenTask}
              onOpenDay={(date, edit) => void turnTo(date, false, edit)}
              onRelocate={(from, to) => {
                if (from === day) {
                  setEntry(null);
                  setLeaf(previous => ({ ...previous, date: to === today ? null : to, edit: to === today }));
                }
              }}
            />
          ) : (
            <>
              <DiaryWatermark strength={canWrite ? islandStrength : Number(centerPrompt)} />
              {entryPath && (
                <DiaryBookmark pressed={starred.has(day)} title={starLabel} onClick={() => void toggleStar(day)} />
              )}
              <header className="mx-auto w-full max-w-[var(--content-width)] shrink-0 px-[clamp(20px,6%,44px)] pb-3 pt-7">
                <div className={`flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1 text-tertiary ${entryPath ? "pr-12" : ""}`}>
                  <time
                    dateTime={day}
                    className="inline-flex min-w-0 items-center gap-2 text-control font-medium tabular-nums tracking-wide"
                    style={{ fontFamily: DISPLAY_TITLE_FONT_FAMILY }}
                  >
                    <SunIcon aria-hidden className="shrink-0 text-[var(--accent-2-text)]" size={15} strokeWidth={1.5} />
                    <span>
                      {diaryName ? markedDate : dateLabel(day, lang, { year: "numeric", weekday: "long" })}
                    </span>
                  </time>
                  <span aria-hidden className="h-px flex-1 bg-[var(--stroke-strong)]" />
                  {diaryReady && (
                    <nav aria-label={t["growth.diary.browse"]} className="flex shrink-0 items-center gap-1">
                      {!isToday && (
                        <Button variant="plain" size="xs" title={t["growth.diary.goToday"]}
                          onClick={() => void turnTo(null)}>
                          {t["date.today"]}
                        </Button>
                      )}
                      <Button variant="plain" size="icon-xs" disabled={!adjacent.previous}
                        title={[t["growth.diary.previous"], adjacent.previous?.date].filter(Boolean).join("\n")}
                        onClick={() => adjacent.previous && void turnTo(adjacent.previous.date)}>
                        <ChevronLeft size={16} />
                      </Button>
                      <Button ref={indexButton} variant="plain" size="xs" className={desk.indexTab}
                        title={t["growth.diary.archive"]} onClick={() => void turnTo(day, true)}>
                        {t["growth.diary.contents"]}
                      </Button>
                      <Button variant="plain" size="icon-xs" disabled={!adjacent.next}
                        title={[t["growth.diary.next"], adjacent.next?.date].filter(Boolean).join("\n")}
                        onClick={() => adjacent.next && void turnTo(adjacent.next.date)}>
                        <ChevronRight size={16} />
                      </Button>
                    </nav>
                  )}
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <DisplayTitle
                    as="h2"
                    tier="l"
                    glowColor="transparent"
                    className={`relative min-w-0 py-1 text-primary ${diaryName ? "truncate" : desk.dateTitle}`}
                    title={title}
                  >
                    {diaryName || markedDate}
                    {entryPath && <InkUnderline className={desk.underline} />}
                  </DisplayTitle>
                  {entryPath && (
                    <span className={desk.pencil}>
                      <RenameButton onClick={() => setRenamePath(entryPath)} />
                    </span>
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
                <TabSessionContext.Provider value={session}>
                  {renderLeaf()}
                </TabSessionContext.Provider>
              </div>
            </>
          )}
        </TodayDiaryBook>
      </div>
      <DeskDetails />
      <GrowthTaskDrawer
        id={drawerId}
        active={active}
        taskStatus={taskStatus}
        layout={tray}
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
          open={active && renamePath !== null && renamePath === entryPath}
          name={diaryName}
          onSave={(name) => setName(day, name)}
          onClose={() => setRenamePath(null)}
        />
      )}
      <ConfirmDialog
        open={active && diaryReady && confirmDelete && entryPath !== null}
        message={t["growth.diary.deleteConfirm"].replace("{name}", diaryName || day)}
        confirmLabel={t["menu.moveToTrash"]}
        onConfirm={async () => {
          if (entryPath) await trashEntry({ date: day, path: entryPath });
        }}
        onClose={() => setConfirmDelete(false)}
      />
    </div>
  );
}
