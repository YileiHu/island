import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, Lock, NotebookPen, Star, Sunrise, Sunset, Trash2 } from "lucide-react";
import WritingFocusButton from "../WritingFocusButton";
import { useWritingFocus } from "../../lib/useWritingFocus";
import Button from "../Button";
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
import { openEmbedTarget } from "../../lib/openDocument";
import { dateKey } from "../../lib/dates";
import { clearDiaryArchiveCache } from "../../lib/diaryCache";
import { useElementSize } from "../useElementSize";
import { seasonTitleStyle } from "./displayTitle";
import GrowthDisplayTitle from "./GrowthDisplayTitle";
import ChronicleRule from "./ChronicleRule";
import type {
  GrowthSeason,
  GrowthTask,
  GrowthTasksPayload,
} from "../../shared/models";
import type { PaletteColor } from "../../lib/colors";
import GrowthSeasonRankSummary from "./GrowthSeasonRankSummary";
import GrowthTasksCard from "./GrowthTasksCard";
import { GrowthDiaryVaultEmpty } from "./GrowthDiaryVault";
import { useDiaryVault } from "../../lib/diaryVault";
import useDiaryMarks from "../../lib/useDiaryMarks";
import useDiaryNames from "../../lib/useDiaryNames";

const NoteEditor = lazy(() => import("../editor/NoteEditor"));

interface Props {
  active: boolean;
  tasks: GrowthTasksPayload;
  capabilityColors: Map<number, PaletteColor>;
  seasons: GrowthSeason[];
  onOpenTask: (task: GrowthTask) => void;
  onDeleteTask: (task: GrowthTask) => void;
  onTaskToggled: (task: GrowthTask, action: "completed" | "reopened") => void;
  onChanged: () => void;
  onOpenSeason: (seasonId: number | null) => void;
}

function dateLabel(date: string, lang: "zh" | "en", options: Intl.DateTimeFormatOptions) {
  const value = new Date(`${date}T00:00:00`);
  if (Number.isNaN(value.getTime())) return date;
  return value.toLocaleDateString(lang === "zh" ? "zh-CN" : "en-US", options);
}

/**
 * Today's diary + the day's tasks and season summary. This is the app's home
 * page; past entries live in the separate diary archive.
 */
export default function GrowthTodayView({
  active,
  tasks,
  capabilityColors,
  seasons,
  onOpenTask,
  onDeleteTask,
  onTaskToggled,
  onChanged,
  onOpenSeason,
}: Props) {
  const { t, lang } = useT();
  const showToast = useToast();
  const workspace = useWorkspace();
  const vault = useDiaryVault();
  const { settingsReady, vaultPath, vaultLock, diaryReady, locked } = vault;
  const [sizeRef, size] = useElementSize<HTMLDivElement>();
  const now = new Date();
  const today = dateKey(now);
  const SunIcon = now.getHours() < 12 ? Sunrise : Sunset;
  const [todayPath, setTodayPath] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [todayError, setTodayError] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const { starred, toggle: toggleStar, setStar } = useDiaryMarks(vaultPath, diaryReady);
  const { names, setName } = useDiaryNames(vaultPath, diaryReady);
  const [renamePath, setRenamePath] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const diaryName = diaryReady && todayPath ? names.get(today) ?? "" : "";

  useEffect(() => {
    setRenamePath(null);
    setConfirmDelete(false);
  }, [active, diaryReady, todayPath, vaultPath, today]);

  const refresh = useCallback(() => setRefreshTick((value) => value + 1), []);

  const todayTab = useMemo(
    () => (todayPath
      ? workspace.state.tabs.find(
          (tab) => tab.kind === "note" && normalizePath(tab.path) === normalizePath(todayPath),
        ) ?? null
      : null),
    [todayPath, workspace.state.tabs],
  );

  useEffect(() => {
    if (!settingsReady || !active) return;
    if (!diaryReady) {
      setTodayPath(null);
      setLoaded(false);
      return;
    }
    let cancelled = false;
    window.desktop
      .getDiaryToday(vaultPath, today)
      .then((result) => {
        if (cancelled) return;
        setTodayPath(result.path);
        setTodayError(false);
      })
      .catch(() => {
        if (cancelled) return;
        setTodayPath(null);
        setTodayError(true);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [settingsReady, diaryReady, vaultPath, today, active, refreshTick, vaultLock.epoch]);

  // The home page should not flash the "no entry today" state before the
  // first read lands; the skeleton itself only appears if the read is slow.
  const todayPending = active && diaryReady && !loaded && !todayError;
  useEffect(() => {
    if (!todayPending) {
      setShowSkeleton(false);
      return;
    }
    const timer = setTimeout(() => setShowSkeleton(true), 150);
    return () => clearTimeout(timer);
  }, [todayPending]);

  useEffect(() => {
    if (!vaultPath) return;
    return window.desktop.onVaultUpdated((updatedPath) => {
      if (normalizePath(updatedPath) === normalizePath(vaultPath)) refresh();
    });
  }, [vaultPath, refresh]);

  useEffect(() => {
    if (!locked) return;
    setTodayPath(null);
  }, [locked, vaultLock.epoch]);

  const createToday = useCallback(async () => {
    if (!vaultPath) return;
    try {
      const result = await window.desktop.openOrCreateDiary(vaultPath, today);
      setTodayPath(result.path);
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
      await window.desktop.deleteNotes([targetPath]);
      // A tab pointed at the file would save it back into existence.
      workspace.invalidateDocs([noteDocId(targetPath)]);
      setTodayPath(null);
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
  const { active: focused, toggle: toggleFocus } = useWritingFocus(active && canWrite ? todayPath : null);
  const starLabel = starred.has(today) ? t["growth.diary.starRemove"] : t["growth.diary.starAdd"];
  const toolbar = useMemo<ToolbarContribution>(() => ({
    hideSidebar: focused,
    actions: diaryReady && vaultPath ? (
      <>
        {todayPath && !focused && (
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
      </>
    ) : undefined,
  }), [focused, vaultPath, diaryReady, vaultLock, showToast, t, todayPath]);
  useToolbarContribution("growth:today-actions", toolbar);

  const currentSeason = seasons.find((season) => season.closedAt === null) ?? null;

  const renderTodayLeft = () => {
    if (!settingsReady) return <SkeletonRows count={7} className="p-2" />;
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
    if (!loaded) {
      return showSkeleton
        ? <SkeletonRows count={7} className="p-2" />
        : <div className="h-full" aria-busy="true" />;
    }
    if (todayError) {
      return (
        <EmptyState
          size="module"
          fill
          icon={<NotebookPen size={32} className="text-faint" />}
          title={t["growth.diary.loadFailed"]}
          actions={<Button variant="secondary" size="sm" onClick={refresh}>{t["growth.diary.retry"]}</Button>}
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
          actions={(
            <Button variant="primary" size="sm" onClick={() => workspace.activateDoc(todayTab.id)}>
              {t["growth.diary.activateTab"]}
            </Button>
          )}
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
            setTodayPath(null);
            refresh();
          }}
          onOpenWikilink={() => {
            showToast(t["editor.diaryLinksUnsupported"], "error");
          }}
          onOpenEmbed={(target) => openEmbedTarget(
            vaultPath,
            target,
            workspace.openDoc,
            (url) => { void window.desktop.openUrl(url); },
          )}
        />
      </Suspense>
    );
  };

  const stacked = !focused && size.width < 880;
  // Center across the full pane. The first track still reserves room for the date.
  const centerPrompt = settingsReady && (!diaryReady || (loaded && !canWrite));
  const date = dateLabel(today, lang, {
    year: "numeric", weekday: "long",
    ...(diaryName ? { month: "long", day: "numeric" } : {}),
  });
  const title = diaryName || dateLabel(today, lang, { month: "long", day: "numeric" });

  // Keep both the editor and the quick-add draft mounted across layout changes.
  return (
    <div ref={sizeRef} className="flex h-full min-h-0 flex-col">
      <div className={`flex min-h-0 flex-1 ${stacked ? "flex-col overflow-y-auto" : ""}`}>
        <section className={`min-w-0 ${centerPrompt
          ? "grid grid-cols-1 grid-rows-[minmax(min-content,1fr)_auto_minmax(0,1fr)] overflow-y-auto"
          : "flex flex-col"} ${stacked
          ? canWrite ? "h-[72%] min-h-[380px] shrink-0" : "min-h-[350px] shrink-0"
          : "min-h-0 flex-1"}`}>
          <header className="mx-auto w-full max-w-[var(--content-width)] shrink-0 px-[clamp(16px,6%,40px)] pt-6">
            <div className="flex min-h-8 items-center gap-3 text-[var(--accent-text)]">
              <time dateTime={today} className="inline-flex min-w-0 items-center gap-2 text-control font-semibold tabular-nums tracking-wide" style={seasonTitleStyle}>
                <SunIcon aria-hidden className="shrink-0" size={17} strokeWidth={1.6} />
                {date}
              </time>
              <ChronicleRule mirror />
              {canWrite && <WritingFocusButton active={focused} onToggle={toggleFocus} />}
            </div>
            <div className="mt-1 flex items-center gap-1">
              <GrowthDisplayTitle as="h2" tier="l" glowColor="var(--accent-muted)"
                className="mr-1 min-w-0 truncate py-1 text-primary" title={title}>
                {title}
              </GrowthDisplayTitle>
              {diaryReady && todayPath && (
                <>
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
                </>
              )}
            </div>
          </header>
          <div className={`flex flex-col ${centerPrompt ? "px-4 py-5" : canWrite ? "min-h-0 flex-1" : "min-h-0 flex-1 overflow-y-auto py-4"}`}>
            {renderTodayLeft()}
          </div>
        </section>
        <aside className={focused ? "hidden" : `relative flex shrink-0 flex-col gap-4 px-6 pb-4 pt-7 ${stacked
          ? "h-[75%] min-h-[430px]"
          : "min-h-0 w-[clamp(300px,30%,400px)]"}`}>
          <span
            aria-hidden
            className={`pointer-events-none absolute ${stacked ? "inset-x-8 top-0 h-px" : "inset-y-8 left-0 w-px"}`}
            style={{
              background: `linear-gradient(to ${stacked ? "right" : "bottom"}, transparent, rgb(var(--c-strong) / 0.65) 12% 88%, transparent)`,
            }}
          />
          <GrowthTasksCard
            tasks={tasks}
            capabilityColors={capabilityColors}
            onOpenTask={onOpenTask}
            onDeleteTask={onDeleteTask}
            onTaskToggled={onTaskToggled}
            onChanged={onChanged}
          />
          <div className="shrink-0">
            <div aria-hidden className="mb-1 flex items-center gap-1 text-tertiary">
              <ChronicleRule />
              <ChronicleRule mirror />
            </div>
            <GrowthSeasonRankSummary
              season={currentSeason}
              showNext
              onOpen={() => onOpenSeason(currentSeason?.id ?? null)}
            />
          </div>
        </aside>
      </div>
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
