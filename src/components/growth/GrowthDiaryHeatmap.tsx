import {
  memo,
  startTransition,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { useT } from "../../i18n";
import { addDays, dateKey } from "../../lib/dates";
import { diaryHeatColor } from "../../lib/diaryHeat";
import { plainTextExcerpt } from "../../lib/growth";
import type { DiaryActivityEntry, DiaryEntrySummary } from "../../shared/models";
import FloatingTooltip from "../FloatingTooltip";

const DAY_MS = 86_400_000;

interface Props {
  year: number;
  entries: DiaryEntrySummary[] | DiaryActivityEntry[];
  /**
   * Missing while the diary is locked: the map shows activity only and
   * no cell is clickable.
   */
  onOpenEntry?: (entry: DiaryEntrySummary) => void;
  locked?: boolean;
}

function isSummary(entry: DiaryEntrySummary | DiaryActivityEntry): entry is DiaryEntrySummary {
  return "preview" in entry;
}

function dayDiff(from: Date, to: Date): number {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / DAY_MS);
}

/**
 * One-year density map: 53-ish weeks × 7 days. Unlocked cells are buttons;
 * empty days and locked metadata cells keep the grid shape but are not
 * focusable.
 */
function GrowthDiaryHeatmap({
  year,
  entries,
  onOpenEntry,
  locked = false,
}: Props) {
  const { t, lang } = useT();
  const weekStart = lang === "zh" ? 1 : 0;
  const todayKey = dateKey(new Date());
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const [tip, setTip] = useState<{
    date: string;
    chars: number | null;
    x: number;
    y: number;
    above: boolean;
  } | null>(null);
  // Reveal the year's entries the first time the map enters the viewport. The
  // delay is per week, so only a handful of cells animate at any moment.
  const [revealedYear, setRevealedYear] = useState<number | null>(null);
  const revealed = revealedYear === year;

  useEffect(() => {
    if (revealed) return;
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setRevealedYear(year);
      return;
    }
    const observer = new IntersectionObserver((observed) => {
      if (!observed.some((entry) => entry.isIntersecting)) return;
      setRevealedYear(year);
      observer.disconnect();
    }, { threshold: 0.15 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [revealed, year]);

  // The hint is anchored in viewport coordinates; scrolling or resizing the
  // container under it would leave it floating over the wrong cell.
  useEffect(() => {
    if (!tip) return;
    const hide = () => setTip(null);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [tip]);

  // A refresh can unmount the hovered cell without firing mouseleave.
  useEffect(() => {
    setTip(null);
  }, [entries, year, locked]);

  const openTip = (
    event: ReactMouseEvent<HTMLElement>,
    entry: DiaryEntrySummary | DiaryActivityEntry,
  ) => {
    const rect = event.currentTarget.getBoundingClientRect();
    // Clamp by the hint's half width so edge cells keep the whole hint inside
    // the window; the width cap mirrors FloatingTooltip's max-width below.
    const halfWidth = Math.min(140, window.innerWidth / 2 - 8);
    const x = Math.min(
      Math.max(rect.left + rect.width / 2, halfWidth),
      window.innerWidth - halfWidth,
    );
    const above = rect.top >= 48;
    setTip({
      date: entry.date,
      chars: entry.chars,
      x,
      y: above ? rect.top - 6 : rect.bottom + 6,
      above,
    });
  };
  const closeTip = () => setTip(null);

  const model = useMemo(() => {
    const entryByDate = new Map(entries.map((entry) => [entry.date, entry]));
    const maxChars = Math.max(
      1,
      ...entries.map((entry) => entry.chars ?? 0),
    );
    const { start, last, weeks } = calendarRange(year, weekStart);
    const monthLabels = Array.from({ length: 12 }, (_, month) => {
      const firstOfMonth = new Date(year, month, 1);
      const next = month < 11 ? new Date(year, month + 1, 1) : addDays(last, 1);
      const startWeek = Math.floor(dayDiff(start, firstOfMonth) / 7);
      const endWeek = month < 11 ? Math.floor(dayDiff(start, next) / 7) : weeks;
      return {
        label: firstOfMonth.toLocaleDateString(lang === "zh" ? "zh-CN" : "en-US", { month: "short" }),
        start: startWeek + 1,
        span: Math.max(1, endWeek - startWeek),
      };
    });

    const cells: {
      key: string;
      inYear: boolean;
      isToday: boolean;
      week: number;
      day: number;
      entry: DiaryEntrySummary | DiaryActivityEntry | null;
    }[] = [];
    for (let week = 0; week < weeks; week++) {
      for (let day = 0; day < 7; day++) {
        const date = addDays(start, week * 7 + day);
        const key = dateKey(date);
        const inYear = date.getFullYear() === year;
        cells.push({
          key,
          inYear,
          isToday: key === todayKey,
          week,
          day,
          entry: inYear ? entryByDate.get(key) ?? null : null,
        });
      }
    }
    return { weeks, monthLabels, cells, maxChars };
  }, [entries, lang, todayKey, weekStart, year]);

  return (
    <div ref={sectionRef} className="min-w-0">
      <div className="overflow-x-auto">
        <div className="min-w-[620px]">
          <div
            className="grid gap-[3px]"
            style={{ gridTemplateColumns: `repeat(${model.weeks}, minmax(0, 1fr))` }}
          >
            {model.monthLabels.map((month) => (
              <span
                key={month.start}
                className="truncate text-caption leading-5 text-tertiary"
                style={{ gridColumn: `${month.start} / span ${month.span}` }}
              >
                {month.label}
              </span>
            ))}
          </div>

          <div
            className="mt-1 grid gap-[3px]"
            style={{
              gridTemplateColumns: `repeat(${model.weeks}, minmax(0, 1fr))`,
              gridAutoFlow: "column",
              gridTemplateRows: "repeat(7, auto)",
            }}
          >
            {model.cells.map((cell) => {
              if (!cell.inYear) {
                return <div key={cell.key} className="aspect-square" aria-hidden />;
              }
              if (!cell.entry) {
                return (
                  <div
                    key={cell.key}
                    aria-hidden
                    data-tooltip={cell.isToday ? t["date.today"] : undefined}
                    className={`aspect-square w-full rounded-chip ${cell.isToday ? "" : "bg-tint/[0.055]"}`}
                    style={cell.isToday ? { backgroundColor: "var(--emphasis)" } : undefined}
                  />
                );
              }
              const entry = cell.entry;
              const detail = entry.chars === null
                ? `${entry.date} · ${t["growth.diary.hasEntry"]}`
                : `${entry.date} · ${t["growth.diary.chars"].replace("{count}", String(entry.chars))}`;
              const revealClass = revealed ? "motion-cell" : "motion-cell-pending";
              const cellStyle: CSSProperties = {
                backgroundColor: cell.isToday
                  ? "var(--emphasis)"
                  : diaryHeatColor(entry.chars, model.maxChars),
                ...(revealed ? { animationDelay: `${cell.week * 3 + cell.day}ms` } : {}),
              };
              if (locked || !onOpenEntry || !isSummary(entry)) {
                return (
                  <div
                    key={cell.key}
                    aria-label={detail}
                    onMouseEnter={(event) => openTip(event, entry)}
                    onMouseLeave={closeTip}
                    className={`aspect-square w-full rounded-chip ${revealClass}`}
                    style={cellStyle}
                  />
                );
              }
              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => onOpenEntry(entry)}
                  onMouseEnter={(event) => openTip(event, entry)}
                  onMouseLeave={closeTip}
                  aria-label={`${detail} ${plainTextExcerpt(entry.preview, 40)}`}
                  className={`aspect-square w-full rounded-chip border-0 p-0 transition-[filter] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent-text)] ${revealClass}`}
                  style={cellStyle}
                />
              );
            })}
          </div>
        </div>
      </div>
      {tip && (
        <FloatingTooltip
          className="fixed max-w-[280px]"
          style={{
            left: tip.x,
            top: tip.y,
            transform: tip.above ? "translate(-50%, -100%)" : "translate(-50%, 0)",
          }}
        >
          <span className="flex items-center justify-center gap-1.5">
            <span className="tabular-nums text-primary">{tip.date}</span>
            <span className="tabular-nums text-faint">
              {tip.chars === null
                ? t["growth.diary.hasEntry"]
                : t["growth.diary.chars"].replace(
                    "{count}",
                    tip.chars.toLocaleString(lang === "zh" ? "zh-CN" : "en-US"),
                  )}
            </span>
          </span>
        </FloatingTooltip>
      )}
    </div>
  );
}

const MemoizedHeatmap = memo(GrowthDiaryHeatmap);

function calendarRange(year: number, weekStart: number) {
  const first = new Date(year, 0, 1);
  const last = new Date(year, 11, 31);
  const start = addDays(first, -((first.getDay() - weekStart + 7) % 7));
  const end = addDays(last, (weekStart + 6 - last.getDay() + 7) % 7);
  const weeks = Math.max(1, Math.ceil((dayDiff(start, end) + 1) / 7));
  return { start, last, weeks };
}

/** The year page can paint and restore scroll before building a year's cells. */
export function ChronicleHeatmap({ pending, ...props }: Props & { pending: boolean }) {
  const { lang } = useT();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (pending || ready) return;
    const idle = window.requestIdleCallback(() => {
      startTransition(() => setReady(true));
    }, { timeout: 350 });
    return () => window.cancelIdleCallback(idle);
  }, [pending, ready]);
  if (ready && !pending) return <MemoizedHeatmap {...props} />;
  const { weeks } = calendarRange(props.year, lang === "zh" ? 1 : 0);
  // Same 20px month labels, 4px margin, 3px gutters and seven square rows.
  return (
    <div aria-busy="true" className="min-w-0 overflow-x-auto">
      <div className="min-w-[620px] pt-6">
        <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}>
          {Array.from({ length: 7 }, (_, row) => (
            <div key={row} className="col-start-1 aspect-square" />
          ))}
        </div>
      </div>
    </div>
  );
}
