import { menuGroups } from "../../lib/menuGroups";
import { useDelayedLoading } from "../../lib/useTidePhase";
import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ListTodo,
  TextCursorInput,
  Star,
  Trash2,
} from "lucide-react";
import Button from "../Button";
import DisplayTitle from "../DisplayTitle";
import ConfirmDialog from "../ConfirmDialog";
import DateField from "../DateField";
import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import Modal from "../Modal";
import DiaryRenameModal from "../DiaryRenameModal";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makeNoteDoc, noteDocId } from "../../lib/workspace/types";
import { noteBaseMenuItems } from "../../lib/noteMenu";
import { dateKey, localDateFromStamp, monthLabel } from "../../lib/dates";
import { tasksByDate, isTaskOverdue, taskDateRange } from "../../lib/taskDates";
import { diaryMonths, type DiaryDay } from "../../lib/diaryHeat";
import { isDiaryDate } from "../../shared/diary";
import {
  clearDiaryArchiveCache,
  readDiaryArchive,
  readDiaryArchiveYears,
  retainDiaryArchiveCache,
  writeDiaryArchive,
} from "../../lib/diaryCache";
import type { MenuItem } from "../ContextMenu";
import type { DiaryEntrySummary, DiaryListResult, GrowthTask, GrowthTasksPayload } from "../../shared/models";
import DiaryMonthMap from "./DiaryMonthMap";
import { DiaryWatermark } from "./TodayInk";
import { DiaryBookmark } from "./TodayDiaryBook";
import { DiaryMonthIndex, DiaryYearStamp } from "./DiaryIndexNavigation";
import styles from "./GrowthDiaryArchive.module.css";
import desk from "./TodayDesk.module.css";
import type useDiaryMarks from "../../lib/useDiaryMarks";
import type useDiaryNames from "../../lib/useDiaryNames";

interface Props {
  active: boolean;
  vaultPath: string;
  currentDate: string;
  version: number;
  tasks: GrowthTasksPayload;
  marks: ReturnType<typeof useDiaryMarks>;
  titles: ReturnType<typeof useDiaryNames>;
  onOpenDay: (date: string, edit?: boolean) => void;
  onRelocate: (from: string, to: string) => void;
  onTrash: (entry: Pick<DiaryEntrySummary, "path" | "date">) => Promise<void>;
  onOpenTask: (task: GrowthTask) => void;
}

function taskMetaLabel(task: GrowthTask): string {
  if (task.completedAt) return localDateFromStamp(task.completedAt);
  const range = taskDateRange(task);
  if (!range) return "";
  return range.start === range.end ? range.start : `${range.start} – ${range.end}`;
}

/** The index is a leaf of the unlocked book. Only opening it reads a whole year. */
export default function GrowthDiaryArchive({
  active, vaultPath, currentDate, version, tasks, marks, titles, onOpenDay, onRelocate, onTrash, onOpenTask,
}: Props) {
  const { t, lang } = useT();
  const splitMenu = useSplitMenu();
  const showToast = useToast();
  const workspace = useWorkspace();
  const today = dateKey(new Date());
  const thisMonth = today.slice(0, 7);
  const backButton = useRef<HTMLButtonElement>(null);
  const indexRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    backButton.current?.focus({ preventScroll: true });
    return () => { mounted.current = false; };
  }, []);

  // Open at the page we came from, even if the whole month or year is blank.
  const [cursor, setCursor] = useState(currentDate.slice(0, 7));
  const year = Number(cursor.slice(0, 4));
  const monthIndex = Number(cursor.slice(5)) - 1;
  const [result, setResult] = useState<DiaryListResult | null>(null);
  const [failedYear, setFailedYear] = useState<number | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [deletingEntry, setDeletingEntry] = useState<DiaryEntrySummary | null>(null);
  const [renameTarget, setRenameTarget] = useState<DiaryEntrySummary | null>(null);
  const [dateTarget, setDateTarget] = useState<DiaryEntrySummary | null>(null);
  const [newDate, setNewDate] = useState("");
  const [movingDate, setMovingDate] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [highlightStars, setHighlightStars] = useState(false);
  const [taskDay, setTaskDay] = useState<string | null>(null);
  const { starred, setStar, reload: reloadMarks } = marks;
  const { names, setName, reload: reloadNames } = titles;

  const refresh = useCallback(() => {
    setFailedYear(null);
    setRefreshTick(value => value + 1);
  }, []);

  // A year is the unit of IO. Paging through its twelve months is local.
  const archive = result?.year === year ? result : readDiaryArchive(vaultPath, year);
  const knownYears = readDiaryArchiveYears(vaultPath) ?? result?.years ?? [];
  const years = [...new Set([year, Number(today.slice(0, 4)), ...knownYears])].sort((a, b) => b - a);
  const showError = failedYear === year && !archive;
  const showSkeleton = useDelayedLoading(active && !archive && !showError);
  useEffect(() => { retainDiaryArchiveCache(vaultPath); }, [vaultPath]);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setFailedYear(null);
    window.desktop.listDiaryEntries(year)
      .then(next => {
        if (cancelled || !mounted.current) return;
        writeDiaryArchive(vaultPath, year, next);
        setResult(next);
      })
      .catch(() => {
        if (!cancelled && mounted.current) setFailedYear(year);
      });
    return () => { cancelled = true; };
  }, [active, vaultPath, year, refreshTick, version]);

  // Dates and week boundaries are known before the year's ink arrives.
  const months = useMemo(
    () => diaryMonths(year, archive?.entries ?? [], starred, today, lang === "zh" ? 1 : 0),
    [year, archive, starred, today, lang],
  );
  const month = months[monthIndex];
  const tasksByDay = useMemo(() => tasksByDate(tasks,
    month.days.flatMap(day => day?.entry ? [day.date] : [])), [month, tasks]);

  const previous = dateKey(new Date(year, monthIndex - 1, 1)).slice(0, 7);
  const next = dateKey(new Date(year, monthIndex + 1, 1)).slice(0, 7);
  const turnYear = (value: number) => {
    const target = `${value}-${cursor.slice(5)}`;
    setCursor(value === Number(today.slice(0, 4)) && target > thisMonth ? thisMonth : target);
  };

  const chooseDay = async (day: DiaryDay) => {
    if (opening || !active || day.future) return;
    if (day.entry) {
      onOpenDay(day.date);
      return;
    }
    setOpening(day.date);
    try {
      // Existing files are opened as-is, including empty drafts and files
      // written elsewhere since the heatmap was read.
      await window.desktop.openOrCreateDiary(day.date);
      if (mounted.current) onOpenDay(day.date, true);
    } catch {
      if (mounted.current) showToast(t["common.saveFailed"], "error");
    } finally {
      if (mounted.current) setOpening(null);
    }
  };

  // Give dialogs, menus, the task drawer and IME composition first refusal.
  useEffect(() => {
    if (!active) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.repeat) return;
      if (document.querySelector('[aria-modal="true"], [data-menu-root]')) return;
      if (!(event.target instanceof Node) || !indexRef.current?.contains(event.target)) return;
      event.preventDefault();
      onOpenDay(currentDate);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [active, currentDate, onOpenDay]);

  const entryMenuItems = useCallback((entry: DiaryEntrySummary): MenuItem[] => {
    const isStarred = starred.has(entry.date);
    const hasTasks = !!tasksByDay.get(entry.date)?.length;
    const navigation = entry.date === today ? []
      : splitMenu(makeNoteDoc(vaultPath, entry.path, entry.title, "diary")).navigation;
    return menuGroups(navigation, [
      {
        label: t["menu.rename"],
        icon: <TextCursorInput size={14} />,
        onClick: () => setRenameTarget(entry),
      },
      {
        label: t["growth.diary.changeDate"],
        icon: <CalendarDays size={14} />,
        onClick: () => {
          setDateTarget(entry);
          setNewDate(entry.date);
        },
      },
      {
        label: isStarred ? t["growth.diary.starRemove"] : t["growth.diary.starAdd"],
        icon: <Star size={14} fill={isStarred ? "currentColor" : "none"} />,
        onClick: () => {
          void setStar(entry.date, !isStarred);
        },
      },
      ...(hasTasks
        ? [{
            label: t["growth.diary.dayTasksView"],
            icon: <ListTodo size={14} />,
            onClick: () => setTaskDay(entry.date),
          }]
        : []),
    ], noteBaseMenuItems(entry, { showInExplorer: t["menu.showInExplorer"] }), [
      {
        label: t["menu.moveToTrash"],
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: () => setDeletingEntry(entry),
      },
    ]);
  }, [t, starred, setStar, tasksByDay, splitMenu, today, vaultPath]);

  const confirmDeleteEntry = async () => {
    if (!deletingEntry) return;
    await onTrash(deletingEntry);
    setDeletingEntry(null);
  };

  const confirmMoveDate = useCallback(async () => {
    if (!vaultPath || !dateTarget || !newDate || newDate === dateTarget.date || movingDate) return;
    setMovingDate(true);
    try {
      if (!await workspace.flushTab(noteDocId(dateTarget.path)) || !mounted.current) return;
      const result = await window.desktop.moveDiaryEntry(dateTarget.date, newDate);
      // A tab pointed at the old file would save it back into existence.
      workspace.invalidateDocs([noteDocId(dateTarget.path)]);
      if (!mounted.current) return;
      setDateTarget(null);
      onRelocate(dateTarget.date, result.date);
      clearDiaryArchiveCache(vaultPath);
      setCursor(result.date.slice(0, 7));
      refresh();
      void reloadMarks();
      void reloadNames();
      showToast(t["growth.diary.dateChanged"].replace("{date}", result.date), "success");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("DIARY_DATE_TAKEN")) {
        showToast(t["growth.diary.dateTaken"], "error");
      } else if (message.includes("DIARY_SOURCE_MISSING")) {
        showToast(t["growth.diary.dateMissing"], "error");
      } else {
        showToast(t["common.saveFailed"], "error");
      }
    } finally {
      setMovingDate(false);
    }
  }, [
    vaultPath, dateTarget, newDate, movingDate, workspace, refresh,
    reloadMarks, reloadNames, showToast, t, onRelocate,
  ]);

  const dayTasks = taskDay ? tasksByDay.get(taskDay) ?? [] : [];
  const openDayTasks = dayTasks.filter((task) => task.completedAt === null);
  const doneDayTasks = dayTasks.filter((task) => task.completedAt !== null);
  const renderDayTask = (task: GrowthTask) => {
    const completed = task.completedAt !== null;
    const meta = taskMetaLabel(task);
    return (
      <li key={task.id}>
        <ItemRow
          onPrimaryClick={() => onOpenTask(task)}
          tooltip={task.notes.trim() || undefined}
          title={(
            <span className={completed ? "text-faint line-through" : "text-primary"}>
              {task.title}
            </span>
          )}
          meta={meta ? (
            <span
              className={`flex-shrink-0 text-caption tabular-nums ${
                !completed && isTaskOverdue(task) ? "text-attention" : "text-faint"
              }`}
            >
              {meta}
            </span>
          ) : undefined}
        />
      </li>
    );
  };

  return (
    <div ref={indexRef} className={`${styles.index} flex min-h-0 flex-1 flex-col`}>
      <div className={styles.scroll}>
        <DiaryBookmark
          pressed={highlightStars}
          title={highlightStars ? t["growth.diary.showAll"] : t["growth.diary.highlightStars"]}
          onClick={() => setHighlightStars(value => !value)}
        />
        <div className={`${styles.sheet} mx-auto flex w-full max-w-[var(--content-width)] flex-col`}>
          <header>
            <nav aria-label={t["growth.diary.browse"]} className={styles.paging}>
              <Button ref={backButton} variant="plain" size="xs" className={desk.indexTab}
                onClick={() => onOpenDay(currentDate)} title={t["growth.diary.returnPage"]}>
                <ArrowLeft size={14} />
                {currentDate === today ? t["date.today"] : currentDate}
              </Button>
              <span aria-hidden className="h-px flex-1 bg-[var(--stroke-strong)]" />
              <Button variant="plain" size="icon-xs" title={t["date.prevMonth"]}
                disabled={!isDiaryDate(previous + "-01")} onClick={() => setCursor(previous)}>
                <ChevronLeft size={16} />
              </Button>
              <Button variant="plain" size="xs" disabled={cursor === thisMonth}
                onClick={() => setCursor(thisMonth)}>
                {t["growth.diary.thisMonth"]}
              </Button>
              <Button variant="plain" size="icon-xs" title={t["date.nextMonth"]}
                disabled={next > thisMonth && !months[monthIndex + 1]?.written}
                onClick={() => setCursor(next)}>
                <ChevronRight size={16} />
              </Button>
            </nav>
            <div className={styles.masthead}>
              <DiaryWatermark className={styles.coast} strength={0.85} />
              <DisplayTitle as="h2" tier="l" glowColor="transparent" className={styles.heading}>
                <span className={styles.longMonth}>{monthLabel(cursor, lang)}</span>
                <span className={styles.shortMonth}>{monthLabel(cursor, lang, "short")}</span>
              </DisplayTitle>
              <DiaryYearStamp year={year} years={years} onTurn={turnYear} />
              <div className={`${styles.totals} text-caption`} aria-live="polite">
                {archive && (
                  <>
                    <span data-tooltip={t["growth.diary.inkHint"]}>
                      <i className={styles.scale} aria-hidden />
                      {t["growth.diary.writtenDays"].replace("{count}", String(month.written))}
                    </span>
                    <span>
                      <i className={styles.outline} aria-hidden />
                      {t["growth.diary.blankDays"].replace("{count}", String(month.blank))}
                    </span>
                    <span className={highlightStars ? undefined : styles.chars}>
                      {highlightStars
                        ? t["growth.diary.starDays"].replace("{count}", String(month.stars))
                        : t["growth.diary.chars"].replace("{count}", month.chars.toLocaleString(lang))}
                    </span>
                  </>
                )}
              </div>
            </div>
          </header>
          {showError ? (
            <EmptyState size="module" fill
              icon={<BookOpen size={32} className="text-faint" />}
              title={t["growth.diary.loadFailed"]}
              cta={{ label: t["growth.diary.retry"], onClick: refresh }}
            />
          ) : (
            <>
              <DiaryMonthMap key={cursor} month={month} today={today} currentDate={currentDate}
                pending={!archive} showSkeleton={!!result || showSkeleton}
                names={names} tasksByDay={tasksByDay} highlightStars={highlightStars}
                opening={opening} onChoose={chooseDay} menuItems={entryMenuItems} />
              <DiaryMonthIndex months={months} selected={cursor} pending={!archive}
                highlightStars={highlightStars} onSelect={setCursor} />
            </>
          )}
        </div>
      </div>
      <Modal
        open={active && taskDay !== null}
        onClose={() => setTaskDay(null)}
        title={taskDay ? t["growth.diary.dayTasksTitle"].replace("{date}", taskDay) : ""}
        icon={ListTodo}
        size="md"
      >
        <div className="space-y-3">
          {dayTasks.length === 0 && (
            <EmptyState size="card" text={t["growth.diary.dayTasksEmpty"]} />
          )}
          {openDayTasks.length > 0 && (
            <section className="space-y-1">
              <div className="flex items-center gap-2 px-2">
                <span className="text-caption text-muted">{t["growth.diary.dayTasksOpen"]}</span>
                <span className="tabular-nums text-caption text-faint">{openDayTasks.length}</span>
              </div>
              <ul>{openDayTasks.map(renderDayTask)}</ul>
            </section>
          )}
          {doneDayTasks.length > 0 && (
            <section className="space-y-1">
              <div className="flex items-center gap-2 px-2">
                <span className="text-caption text-muted">{t["growth.tasks.completed"]}</span>
                <span className="tabular-nums text-caption text-faint">{doneDayTasks.length}</span>
              </div>
              <ul>{doneDayTasks.map(renderDayTask)}</ul>
            </section>
          )}
        </div>
      </Modal>

      <DiaryRenameModal
        open={active && renameTarget !== null}
        name={renameTarget ? names.get(renameTarget.date) ?? "" : ""}
        onClose={() => setRenameTarget(null)}
        onSave={(name) => renameTarget ? setName(renameTarget.date, name) : Promise.resolve(false)}
      />

      <Modal
        open={active && dateTarget !== null}
        onClose={() => {
          if (!movingDate) setDateTarget(null);
        }}
        title={t["growth.diary.changeDate"]}
        icon={CalendarDays}
        size="sm"
        closeOnBackdrop={!movingDate}
        closeOnEscape={!movingDate}
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={movingDate}
              onClick={() => setDateTarget(null)}
            >
              {t["growth.cancel"]}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={movingDate || !newDate || newDate === dateTarget?.date}
              onClick={() => {
                void confirmMoveDate();
              }}
            >
              {t["growth.diary.changeDateConfirm"]}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-caption text-muted">
            {t["growth.diary.changeDateDesc"].replace("{date}", dateTarget?.date ?? "")}
          </p>
          <label className="block space-y-1">
            <span className="block text-caption text-muted">{t["growth.diary.changeDateLabel"]}</span>
            <DateField value={newDate} onChange={setNewDate} allowClear={false} />
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={active && deletingEntry !== null}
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
