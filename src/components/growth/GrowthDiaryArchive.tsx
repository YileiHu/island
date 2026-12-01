import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CalendarDays, LocateFixed, Lock, Star, Trash2 } from "lucide-react";
import Badge from "../Badge";
import Button from "../Button";
import ChipTabs from "../ChipTabs";
import ConfirmDialog from "../ConfirmDialog";
import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import SectionCard from "../SectionCard";
import SelectButton from "../SelectButton";
import { SkeletonRows } from "../Skeleton";
import { useToolbarContribution, type ToolbarContribution } from "../toolbar/ToolbarProvider";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makeNoteDoc, noteDocId, normalizePath } from "../../lib/workspace/types";
import { noteBaseMenuItems } from "../../lib/noteMenu";
import { dateKey, localDateFromStamp, monthLabel } from "../../lib/dates";
import { plainTextExcerpt } from "../../lib/growth";
import {
  clearDiaryArchiveCache,
  readDiaryArchive,
  readDiaryArchiveYears,
  retainDiaryArchiveCache,
  writeDiaryArchive,
  writeDiaryArchiveView,
} from "../../lib/diaryCache";
import type { MenuItem } from "../ContextMenu";
import type { DiaryEntrySummary, GrowthTask, GrowthTasksPayload } from "../../shared/models";
import GrowthDiaryHeatmap from "./GrowthDiaryHeatmap";
import { GrowthDiaryVaultEmpty } from "./GrowthDiaryVault";
import { GRADE_MARK_FONT_FAMILY } from "./GrowthGradeMark";
import { useDiaryVault } from "../../lib/diaryVault";
import useDiaryMarks from "../../lib/useDiaryMarks";

interface Props {
  active: boolean;
  tasks: GrowthTasksPayload;
  /** Today's entry belongs to the home page, not the archive. */
  onOpenToday: () => void;
}

function tasksOnDate(tasks: GrowthTasksPayload, date: string): number {
  const ids = new Set<number>();
  const touches = (task: GrowthTask) => {
    const start = task.scheduledDate ?? task.dueDate;
    const end = task.dueDate ?? task.scheduledDate;
    return Boolean(start && end && start <= date && date <= end);
  };
  for (const task of tasks.open) {
    if (touches(task)) ids.add(task.id);
  }
  for (const task of tasks.completed) {
    if (touches(task) || localDateFromStamp(task.completedAt) === date) ids.add(task.id);
  }
  return ids.size;
}

function weekdayShort(date: string, lang: "zh" | "en"): string {
  const value = new Date(`${date}T00:00:00`);
  if (Number.isNaN(value.getTime())) return "";
  return value.toLocaleDateString(lang === "zh" ? "zh-CN" : "en-US", { weekday: "short" });
}

/**
 * Past diary entries. This page is intentionally editor-free: it owns the
 * year heatmap, month filter, and one scrollable list, and the note editor /
 * task rail stay on the today page. That keeps the archive cheap to mount and
 * gives the heatmap the full content width.
 */
export default function GrowthDiaryArchive({ active, tasks, onOpenToday }: Props) {
  const { t, lang } = useT();
  const showToast = useToast();
  const workspace = useWorkspace();
  const vault = useDiaryVault();
  const { settingsReady, vaultPath, locked, vaultLock, diaryReady } = vault;
  const today = dateKey(new Date());
  const currentYear = Number(today.slice(0, 4));

  const [years, setYears] = useState<number[]>([]);
  const [archiveYear, setArchiveYear] = useState<number | null>(null);
  const [archiveMonth, setArchiveMonth] = useState<string | null>(null);
  const [entries, setEntries] = useState<DiaryEntrySummary[]>([]);
  // Vault + year the current entries belong to; a year switch never paints the
  // old list under the new heading or shows the empty state while loading.
  const [entriesKey, setEntriesKey] = useState<string | null>(null);
  const [archiveError, setArchiveError] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [deletingEntry, setDeletingEntry] = useState<DiaryEntrySummary | null>(null);
  const [starredOnly, setStarredOnly] = useState(false);
  const [focusedDate, setFocusedDate] = useState<string | null>(null);
  const { starred, setStar } = useDiaryMarks(vaultPath, diaryReady);

  const refresh = useCallback(() => {
    setArchiveError(false);
    setRefreshTick((value) => value + 1);
  }, []);

  const cachedYears = vaultPath ? readDiaryArchiveYears(vaultPath) : null;
  const knownYears = years.length > 0 ? years : (cachedYears ?? []);
  const defaultArchiveYear = knownYears.includes(currentYear)
    ? currentYear
    : (knownYears[0] ?? currentYear);
  const effectiveArchiveYear = archiveYear !== null && (years.length === 0 || years.includes(archiveYear))
    ? archiveYear
    : defaultArchiveYear;

  // Cache-first rendering: a previously read year paints immediately and is
  // revalidated below, so switching back or re-entering the view never waits.
  const archiveKey = `${vaultPath}\0${effectiveArchiveYear}`;
  const liveReady = entriesKey === archiveKey;
  const cacheLookup = vaultPath && diaryReady
    ? readDiaryArchive(vaultPath, effectiveArchiveYear)
    : null;
  const cachedEntry = liveReady ? null : cacheLookup;
  const displayEntries = cachedEntry ? cachedEntry.result.entries : entries;
  const displayYears = liveReady
    ? years
    : cachedEntry
      ? cachedEntry.result.years
      : (cachedYears ?? years);
  const displayReady = liveReady || cachedEntry !== null;
  const showError = archiveError && !displayReady;
  // The very first read keeps the delayed skeleton (a fast disk should not
  // flash one); a deliberate year switch shows the local skeleton immediately.
  const firstArchiveLoad = entriesKey === null;
  const contentPending = !displayReady && !showError;
  const delayedSkeleton = contentPending && firstArchiveLoad;

  useEffect(() => {
    if (!active || !settingsReady) return;
    if (!diaryReady) {
      setEntries([]);
      setEntriesKey(null);
      setArchiveError(false);
      return;
    }
    const year = effectiveArchiveYear;
    const key = `${vaultPath}\0${year}`;
    let cancelled = false;
    setArchiveError(false);
    window.prism
      .listDiaryEntries(vaultPath, year)
      .then((result) => {
        if (cancelled) return;
        setEntries(result.entries);
        setYears(result.years);
        setEntriesKey(key);
        setArchiveError(false);
        writeDiaryArchive(vaultPath, year, result);
      })
      .catch(() => {
        // Keep cache / previously loaded summaries on a failed revalidation;
        // the error state is only for a year with nothing to show.
        if (cancelled) return;
        setArchiveError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [
    active, settingsReady, diaryReady, vaultPath, effectiveArchiveYear,
    refreshTick, vaultLock.epoch,
  ]);

  useEffect(() => {
    if (!delayedSkeleton) {
      setShowSkeleton(false);
      return;
    }
    const timer = setTimeout(() => setShowSkeleton(true), 150);
    return () => clearTimeout(timer);
  }, [delayedSkeleton]);

  // The page shell survives a year switch now; restore the year's remembered
  // scroll offset (or start at the top) after the commit.
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollTopRef = useRef(0);
  useEffect(() => {
    const cached = vaultPath && diaryReady
      ? readDiaryArchive(vaultPath, effectiveArchiveYear)
      : null;
    const top = cached?.view.scrollTop ?? 0;
    scrollTopRef.current = top;
    scrollRef.current?.scrollTo({ top });
  }, [effectiveArchiveYear, vaultPath, diaryReady]);

  /** Context-menu action: open the entry's month and flash its row in the list. */
  const selectEntryInList = useCallback((entry: DiaryEntrySummary) => {
    // The star lens would hide an unstarred target, so widen it first.
    if (starredOnly && !starred.has(entry.date)) setStarredOnly(false);
    setArchiveMonth(entry.date.slice(0, 7));
    setFocusedDate(entry.date);
  }, [starred, starredOnly]);

  useEffect(() => {
    if (!focusedDate) return;
    // Wait one frame so the month card and its row exist before scrolling.
    const frame = requestAnimationFrame(() => {
      scrollRef.current
        ?.querySelector<HTMLElement>(`[data-diary-date="${focusedDate}"]`)
        ?.scrollIntoView({
          block: "center",
          behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
            ? "auto"
            : "smooth",
        });
    });
    // The CSS animation runs 3.2s (breathing + slow fade); keep the class
    // slightly longer so its transparent final frame is what gets removed.
    const timer = setTimeout(() => setFocusedDate(null), 3300);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [focusedDate]);

  // Only one vault is ever used for the diary; don't retain other previews.
  useEffect(() => {
    if (!vaultPath) return;
    retainDiaryArchiveCache(vaultPath);
  }, [vaultPath]);

  useEffect(() => {
    if (!vaultPath) return;
    return window.prism.onVaultUpdated((updatedPath) => {
      if (normalizePath(updatedPath) === normalizePath(vaultPath)) {
        clearDiaryArchiveCache(vaultPath);
        refresh();
      }
    });
  }, [vaultPath, refresh]);

  useEffect(() => {
    if (!locked) return;
    clearDiaryArchiveCache();
    setEntries([]);
    setYears([]);
    setEntriesKey(null);
  }, [locked, vaultLock.epoch]);

  useEffect(() => {
    if (!settingsReady || !vaultPath || diaryReady) return;
    clearDiaryArchiveCache(vaultPath);
  }, [settingsReady, vaultPath, diaryReady]);

  const yearOptions = useMemo(
    () => displayYears.map((year) => ({
      value: String(year),
      label: t["growth.diary.year"].replace("{year}", String(year)),
    })),
    [t, displayYears],
  );

  const visibleYear = effectiveArchiveYear;
  const yearEntries = useMemo(
    () => displayEntries.filter((entry) => entry.date.startsWith(`${visibleYear}-`)),
    [displayEntries, visibleYear],
  );
  // The star lens narrows the browsing surfaces (month chips and list); the
  // year header and the heatmap keep describing the whole year.
  const lensEntries = useMemo(
    () => (starredOnly ? yearEntries.filter((entry) => starred.has(entry.date)) : yearEntries),
    [starredOnly, starred, yearEntries],
  );
  const archiveGroups = useMemo(() => {
    const groups = new Map<string, DiaryEntrySummary[]>();
    for (const entry of lensEntries) {
      const month = entry.date.slice(0, 7);
      const list = groups.get(month) ?? [];
      list.push(entry);
      groups.set(month, list);
    }
    return Array.from(groups.entries());
  }, [lensEntries]);
  const monthItems = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of lensEntries) {
      const month = entry.date.slice(0, 7);
      counts.set(month, (counts.get(month) ?? 0) + 1);
    }
    const items = [{
      key: "all",
      label: t["growth.chronicle.all"],
      meta: String(lensEntries.length),
    }];
    for (let month = 1; month <= 12; month++) {
      const key = `${visibleYear}-${String(month).padStart(2, "0")}`;
      const count = counts.get(key) ?? 0;
      if (count === 0) continue;
      items.push({
        key,
        label: new Date(`${key}-01T00:00:00`).toLocaleDateString(
          lang === "zh" ? "zh-CN" : "en-US",
          { month: "short" },
        ),
        meta: String(count),
      });
    }
    return items;
  }, [lang, t, visibleYear, lensEntries]);
  const currentMonth = today.slice(0, 7);
  const latestMonth = [...monthItems].reverse().find((item) => item.key !== "all")?.key;
  const autoMonth = visibleYear === currentYear
    ? (monthItems.some((item) => item.key === currentMonth) ? currentMonth : (latestMonth ?? "all"))
    : "all";
  // Restore the month that belongs to this year (cache) before falling back to
  // the month heuristic; a manual pick still wins.
  const rememberedMonth = cacheLookup?.view.month ?? null;
  const activeMonth = archiveMonth && monthItems.some((item) => item.key === archiveMonth)
    ? archiveMonth
    : rememberedMonth && monthItems.some((item) => item.key === rememberedMonth)
      ? rememberedMonth
      : autoMonth;
  const visibleGroups = activeMonth === "all"
    ? archiveGroups
    : archiveGroups.filter(([month]) => month === activeMonth);

  const totalChars = useMemo(
    () => yearEntries.reduce((sum, entry) => sum + entry.chars, 0),
    [yearEntries],
  );
  const activeMonthCount = useMemo(
    () => new Set(yearEntries.map((entry) => entry.date.slice(0, 7))).size,
    [yearEntries],
  );

  const saveView = useCallback(() => {
    if (!vaultPath) return;
    writeDiaryArchiveView(vaultPath, effectiveArchiveYear, {
      month: activeMonth,
      scrollTop: scrollTopRef.current,
    });
  }, [vaultPath, effectiveArchiveYear, activeMonth]);
  // The view unmounts when the user opens a note or leaves the module; keep
  // the scroll / month for the next visit without reading a detached DOM node.
  const saveViewRef = useRef(saveView);
  saveViewRef.current = saveView;
  useEffect(() => () => saveViewRef.current(), []);

  const toolbar = useMemo<ToolbarContribution>(() => {
    // Never print the previous year's filtered-to-zero count while the new
    // year is still loading.
    const countText = showError
      ? t["growth.diary.loadFailed"]
      : displayReady
        ? t["growth.diary.entries"].replace("{count}", String(yearEntries.length))
        : t["growth.loading"];
    const canLock = Boolean(vaultPath && diaryReady);
    const canStar = displayReady && (yearEntries.length > 0 || starredOnly);
    return {
      subtitle: (
        <span className="truncate whitespace-nowrap text-caption text-faint" title={countText}>
          {countText}
        </span>
      ),
      actions: yearOptions.length > 0 || canStar || (canLock && vaultPath) ? (
        <>
          {yearOptions.length > 0 && (
            <SelectButton
              variant="pill"
              className="w-28"
              value={String(effectiveArchiveYear)}
              options={yearOptions}
              onChange={(value) => {
                saveView();
                const nextYear = Number(value);
                setArchiveError(false);
                setFocusedDate(null);
                setArchiveYear(nextYear);
                setArchiveMonth(
                  vaultPath ? readDiaryArchive(vaultPath, nextYear)?.view.month ?? null : null,
                );
              }}
              ariaLabel={t["growth.diary.archive"]}
            />
          )}
          {canStar && (
            <Button
              variant="ghost"
              size="icon-sm"
              active={starredOnly}
              title={t["growth.diary.starOnly"]}
              aria-label={t["growth.diary.starOnly"]}
              onClick={() => setStarredOnly((value) => !value)}
            >
              <Star size={14} fill={starredOnly ? "currentColor" : "none"} />
            </Button>
          )}
          {canLock && vaultPath && (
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
          )}
        </>
      ) : undefined,
    };
  }, [
    t, showError, displayReady, yearEntries.length, yearOptions, effectiveArchiveYear,
    saveView, vaultPath, diaryReady, vaultLock, showToast, starredOnly,
  ]);
  useToolbarContribution("growth:diary-actions", toolbar);

  const entryMenuItems = useCallback((entry: DiaryEntrySummary): MenuItem[] => {
    const isStarred = starred.has(entry.date);
    return [
      {
        label: isStarred ? t["growth.diary.starRemove"] : t["growth.diary.starAdd"],
        icon: <Star size={14} fill={isStarred ? "currentColor" : "none"} />,
        onClick: () => {
          void setStar(entry.date, !isStarred);
        },
      },
      { label: "", separator: true },
      ...noteBaseMenuItems(entry, { showInExplorer: t["menu.showInExplorer"] }),
      {
        label: t["growth.diary.copyDate"],
        icon: <CalendarDays size={14} />,
        onClick: () => {
          void navigator.clipboard.writeText(entry.date)
            .then(() => showToast(t["growth.diary.copiedDate"]))
            .catch(() => showToast(t["common.actionFailed"], "error"));
        },
      },
      { label: "", separator: true },
      {
        label: t["menu.moveToTrash"],
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: () => setDeletingEntry(entry),
      },
    ];
  }, [showToast, t, starred, setStar]);

  // The locate action only makes sense from the heatmap; a list row is already
  // in the list. Keep the row menu free of the redundant entry.
  const heatmapMenuItems = useCallback((entry: DiaryEntrySummary): MenuItem[] => [
    {
      label: t["growth.diary.locateInList"],
      icon: <LocateFixed size={14} />,
      onClick: () => selectEntryInList(entry),
    },
    ...entryMenuItems(entry),
  ], [entryMenuItems, selectEntryInList, t]);

  const confirmDeleteEntry = useCallback(async () => {
    if (!deletingEntry) return;
    const target = deletingEntry;
    try {
      const result = await window.prism.trashFile(target.path);
      if (!result.success) {
        showToast(t["vault.deleteFailed"].replace("{error}", result.error ?? ""), "error");
        throw new Error("trash failed");
      }
      await window.prism.deleteNotes([target.path]);
      workspace.closeDoc(noteDocId(target.path));
      setDeletingEntry(null);
      showToast(t["vault.trashed"]);
      // A star is keyed by date; drop it so recreating the same day later
      // does not resurrect an old highlight.
      void setStar(target.date, false);
      refresh();
    } catch {
      showToast(t["common.deleteFailed"], "error");
      throw new Error("delete failed");
    }
  }, [deletingEntry, refresh, setStar, showToast, t, workspace]);

  const openEntry = useCallback((entry: DiaryEntrySummary) => {
    if (!vaultPath) return;
    if (entry.date === today) {
      onOpenToday();
      return;
    }
    workspace.openDoc(makeNoteDoc(vaultPath, entry.path, entry.title, "diary"));
  }, [onOpenToday, today, vaultPath, workspace]);

  if (!settingsReady) {
    return <SkeletonRows count={8} className="p-3" />;
  }
  if (!diaryReady) {
    return (
      <GrowthDiaryVaultEmpty
        vault={vault}
        onUnlock={() => vaultLock.requestUnlock(vaultPath, refresh)}
      />
    );
  }

  // The page shell (year heading + scroll container) stays mounted across a
  // year switch; only this content region swaps. That removes the blank /
  // skeleton flash of the old full-page unmount.
  const showBlockingSkeleton = contentPending && (!firstArchiveLoad || showSkeleton);

  return (
    <div
      ref={scrollRef}
      onScroll={(event) => { scrollTopRef.current = event.currentTarget.scrollTop; }}
      className="h-full overflow-y-auto px-4 py-4 [scrollbar-gutter:stable]"
    >
      <div className="mx-auto flex w-full max-w-[1120px] flex-col">
        <header className="flex flex-wrap items-end justify-between gap-3 px-1 pb-3">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h2
              className="text-[28px] font-semibold leading-none tabular-nums text-primary"
              style={{ fontFamily: GRADE_MARK_FONT_FAMILY }}
            >
              {visibleYear}
            </h2>
            {!showError ? (
              <span className="text-caption text-faint">
                {displayReady
                  ? t["growth.diary.entries"].replace("{count}", String(yearEntries.length))
                  : t["growth.loading"]}
              </span>
            ) : null}
            {displayReady && yearEntries.length > 0 && (
              <span className="text-caption text-faint">
                {"· "}
                {t["growth.diary.chars"].replace(
                  "{count}",
                  totalChars.toLocaleString(lang === "zh" ? "zh-CN" : "en-US"),
                )}
                {" · "}
                {t["growth.diary.activeMonths"].replace("{count}", String(activeMonthCount))}
              </span>
            )}
          </div>
        </header>

        {showError ? (
          <EmptyState
            size="module"
            icon={<BookOpen size={32} className="text-faint" />}
            title={t["growth.diary.loadFailed"]}
            actions={<Button variant="secondary" size="sm" onClick={refresh}>{t["growth.diary.retry"]}</Button>}
          />
        ) : contentPending ? (
          showBlockingSkeleton ? (
            <div aria-busy="true">
              <SkeletonRows count={8} className="p-3" />
            </div>
          ) : (
            <div className="min-h-[320px]" aria-busy="true" />
          )
        ) : yearEntries.length === 0 ? (
          <EmptyState
            size="module"
            icon={<BookOpen size={32} className="text-faint" />}
            title={t["growth.diary.archiveEmpty"]}
            description={t["growth.diary.archiveEmptyHint"]}
            actions={(
              <Button variant="primary" size="sm" onClick={onOpenToday}>
                {t["growth.diary.goToday"]}
              </Button>
            )}
          />
        ) : (
          <div key={visibleYear} className="anim-fade-in">
            <GrowthDiaryHeatmap
              year={visibleYear}
              entries={yearEntries}
              starredDates={starred}
              onOpenEntry={openEntry}
              cellMenuItems={heatmapMenuItems}
            />

            {starredOnly && lensEntries.length === 0 ? (
              <div className="mt-3">
                <EmptyState
                  size="card"
                  icon={<Star size={18} className="text-faint" />}
                  text={t["growth.diary.starEmpty"]}
                />
              </div>
            ) : (
              <>
                <div className="mt-3">
                  <ChipTabs
                    items={monthItems}
                    value={activeMonth}
                    onChange={(key) => {
                      setFocusedDate(null);
                      setArchiveMonth(key ?? "all");
                    }}
                    collapse
                    ariaLabel={t["growth.diary.archive"]}
                  />
                </div>

                {visibleGroups.map(([month, items]) => (
                  <SectionCard
                    key={month}
                    title={monthLabel(month, lang)}
                    count={items.length}
                    className="mt-3"
                    bodyClassName="p-1"
                    style={activeMonth === "all"
                      ? { contentVisibility: "auto", containIntrinsicSize: "320px" }
                      : undefined}
                  >
                    <ul>
                      {items.map((entry) => {
                        const taskCount = tasksOnDate(tasks, entry.date);
                        return (
                          <li key={entry.path} data-diary-date={entry.date}>
                            <ItemRow
                              onPrimaryClick={() => openEntry(entry)}
                              menuItems={entryMenuItems(entry)}
                              className={
                                focusedDate === entry.date ? "diary-row-locate" : undefined
                              }
                              leading={(
                                <span className="flex w-14 flex-shrink-0 flex-col items-start text-caption tabular-nums">
                                  <span className="font-medium text-primary">{entry.date.slice(5)}</span>
                                  <span className="text-meta text-faint">{weekdayShort(entry.date, lang)}</span>
                                </span>
                              )}
                              title={(
                                <span className="block min-w-0 truncate text-body text-primary">
                                  {plainTextExcerpt(entry.preview, 180) || entry.title}
                                </span>
                              )}
                              meta={(
                                <span className="flex flex-shrink-0 items-center gap-1">
                                  {starred.has(entry.date) && (
                                    <span
                                      className="inline-flex text-[var(--accent-text)]"
                                      title={t["growth.diary.star"]}
                                      aria-label={t["growth.diary.star"]}
                                    >
                                      <Star size={12} fill="currentColor" />
                                    </span>
                                  )}
                                  {taskCount > 0 && (
                                    <Badge variant="outline">
                                      {t["growth.diary.taskCount"].replace("{count}", String(taskCount))}
                                    </Badge>
                                  )}
                                </span>
                              )}
                            />
                          </li>
                        );
                      })}
                    </ul>
                  </SectionCard>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={deletingEntry !== null}
        message={deletingEntry
          ? t["growth.diary.deleteConfirm"].replace("{name}", deletingEntry.title)
          : ""}
        confirmLabel={t["menu.moveToTrash"]}
        onConfirm={confirmDeleteEntry}
        onClose={() => setDeletingEntry(null)}
      />
    </div>
  );
}
