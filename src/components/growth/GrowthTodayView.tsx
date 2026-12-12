import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, Lock, NotebookPen, Star, Trash2 } from "lucide-react";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import DiaryRenameModal from "../DiaryRenameModal";
import { RenameButton } from "../RenameModal";
import EmptyState from "../EmptyState";
import { SkeletonRows } from "../Skeleton";
import Spinner from "../Spinner";
import { useToolbarContribution, type ToolbarContribution } from "../toolbar/ToolbarProvider";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { normalizePath, noteDocId } from "../../lib/workspace/types";
import { openEmbedTarget } from "../../lib/openDocument";
import { dateKey } from "../../lib/dates";
import { clearDiaryArchiveCache } from "../../lib/diaryCache";
import { useElementSize } from "../useElementSize";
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

function dateLabel(date: string, lang: "zh" | "en"): string {
  const value = new Date(`${date}T00:00:00`);
  if (Number.isNaN(value.getTime())) return date;
  return value.toLocaleDateString(lang === "zh" ? "zh-CN" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  });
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
  const today = dateKey(new Date());
  const [todayPath, setTodayPath] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [todayError, setTodayError] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const { starred, toggle: toggleStar, setStar } = useDiaryMarks(vaultPath, diaryReady);
  const { names, setName } = useDiaryNames(vaultPath, diaryReady);
  const [renamePath, setRenamePath] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const diaryName = names.get(today) ?? "";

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
  const todayPending = active && !loaded && !todayError;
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
      workspace.closeDoc(noteDocId(targetPath));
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

  const toolbar = useMemo<ToolbarContribution>(() => {
    const text = dateLabel(today, lang);
    const canLock = Boolean(vaultPath && diaryReady);
    return {
      subtitle: (
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 whitespace-nowrap text-caption text-faint" title={text}>{text}</span>
          {diaryReady && todayPath && diaryName && (
            <span className="min-w-0 truncate text-body font-medium text-[var(--accent-text)]" title={diaryName}>
              {diaryName}
            </span>
          )}
          {diaryReady && todayPath && <RenameButton onClick={() => setRenamePath(todayPath)} />}
        </div>
      ),
      actions: canLock && vaultPath ? (
        <>
          {todayPath && (
            <Button
              variant="ghost"
              size="icon-sm"
              title={starred.has(today) ? t["growth.diary.starRemove"] : t["growth.diary.starAdd"]}
              aria-label={starred.has(today) ? t["growth.diary.starRemove"] : t["growth.diary.starAdd"]}
              onClick={() => {
                void toggleStar(today);
              }}
            >
              <Star size={14} fill={starred.has(today) ? "currentColor" : "none"} />
            </Button>
          )}
          {todayPath && (
            <Button
              variant="ghost"
              size="icon-sm"
              title={t["growth.diary.deleteToday"]}
              aria-label={t["growth.diary.deleteToday"]}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={14} />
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
            <Lock size={14} />
          </Button>
        </>
      ) : undefined,
    };
  }, [
    today, lang, vaultPath, diaryReady, diaryName, vaultLock, showToast, t, todayPath, starred, toggleStar,
  ]);
  useToolbarContribution("growth:today-actions", toolbar);

  if (!settingsReady) {
    return <SkeletonRows count={7} className="p-2" />;
  }
  if (!diaryReady) {
    return (
      <GrowthDiaryVaultEmpty
        vault={vault}
        onUnlock={() => vaultLock.requestUnlock(vaultPath, refresh)}
      />
    );
  }

  const currentSeason = seasons.find((season) => season.closedAt === null) ?? null;

  const renderTodayLeft = () => {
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
      <Suspense fallback={(
        <div className="h-full flex items-center justify-center">
          <Spinner size={20} className="text-muted" />
        </div>
      )}>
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

  const wide = size.width >= 1000;

  const rightRail = (
    <aside
      className={`flex min-h-0 flex-col gap-2 ${wide ? "w-[440px] flex-shrink-0" : "min-h-[420px]"}`}
    >
      <GrowthSeasonRankSummary
        season={currentSeason}
        showNext
        onOpen={() => onOpenSeason(currentSeason?.id ?? null)}
      />
      <div className="flex min-h-0 flex-1 flex-col">
        <GrowthTasksCard
          tasks={tasks}
          capabilityColors={capabilityColors}
          onOpenTask={onOpenTask}
          onDeleteTask={onDeleteTask}
          onTaskToggled={onTaskToggled}
          onChanged={onChanged}
        />
      </div>
    </aside>
  );

  return (
    <div ref={sizeRef} className="flex h-full min-h-0 flex-col">
      {wide ? (
        <div className="flex h-full min-h-0 gap-2 p-2">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">{renderTodayLeft()}</div>
          {rightRail}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2 [scrollbar-gutter:stable]">
          <div className="flex min-h-[420px] min-w-0 flex-col">{renderTodayLeft()}</div>
          {rightRail}
        </div>
      )}
      {diaryReady && (
        <DiaryRenameModal
          open={active && renamePath !== null && renamePath === todayPath}
          name={diaryName}
          onSave={(name) => setName(today, name)}
          onClose={() => setRenamePath(null)}
        />
      )}
      <ConfirmDialog
        open={active && confirmDelete && todayPath !== null}
        message={t["growth.diary.deleteConfirm"].replace("{name}", diaryName || today)}
        confirmLabel={t["menu.moveToTrash"]}
        onConfirm={confirmDeleteToday}
        onClose={() => setConfirmDelete(false)}
      />
    </div>
  );
}
