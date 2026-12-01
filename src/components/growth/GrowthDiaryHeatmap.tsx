import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useT } from "../../i18n";
import { addDays, dateKey } from "../../lib/dates";
import { plainTextExcerpt } from "../../lib/growth";
import type { DiaryActivityEntry, DiaryEntrySummary } from "../../shared/models";

const DAY_MS = 86_400_000;
const PRESENCE_PERCENT = 45;

interface Props {
  year: number;
  entries: DiaryEntrySummary[] | DiaryActivityEntry[];
  /**
   * Missing while a private vault is locked: the map shows activity only and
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

function fillColor(chars: number | null, maxChars: number): string {
  if (chars === null) {
    return `color-mix(in srgb, var(--accent) ${PRESENCE_PERCENT}%, transparent)`;
  }
  const ratio = maxChars > 0 ? chars / maxChars : 0;
  const percent = ratio > 0.75 ? 88 : ratio > 0.5 ? 62 : ratio > 0.25 ? 38 : 20;
  return `color-mix(in srgb, var(--accent) ${percent}%, transparent)`;
}

/**
 * One-year density map: 53-ish weeks × 7 days. Unlocked cells are buttons;
 * empty days and locked metadata cells keep the grid shape but are not
 * focusable.
 */
export default function GrowthDiaryHeatmap({ year, entries, onOpenEntry, locked = false }: Props) {
  const { t, lang } = useT();
  const weekStart = lang === "zh" ? 1 : 0;
  const todayKey = dateKey(new Date());
  const sectionRef = useRef<HTMLElement | null>(null);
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

  const model = useMemo(() => {
    const entryByDate = new Map(entries.map((entry) => [entry.date, entry]));
    const maxChars = Math.max(
      1,
      ...entries.map((entry) => entry.chars ?? 0),
    );
    const first = new Date(year, 0, 1);
    const last = new Date(year, 11, 31);
    const start = addDays(first, -((first.getDay() - weekStart + 7) % 7));
    const end = addDays(last, (weekStart + 6 - last.getDay() + 7) % 7);
    const weeks = Math.max(1, Math.ceil((dayDiff(start, end) + 1) / 7));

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

  const hint = weekStart === 1 ? t["growth.diary.heatmapHintMon"] : t["growth.diary.heatmapHintSun"];
  const legend = [20, 38, 62, 88];
  const hasIntensity = entries.some((entry) => entry.chars !== null);

  return (
    <section ref={sectionRef} className="rounded-card border border-strong/40 bg-surface p-3">
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-caption font-medium text-primary">
          {t["growth.diary.year"].replace("{year}", String(year))}
        </span>
        <span className="text-meta text-faint">
          {locked
            ? hasIntensity
              ? t["growth.diary.heatmapLocked"]
              : t["growth.diary.heatmapLockedPresence"]
            : hint}
        </span>
        <span className="ml-auto flex items-center gap-1 text-meta text-faint">
          {locked && !hasIntensity ? (
            <>
              <span
                className="h-2.5 w-2.5 rounded-[2px]"
                style={{
                  backgroundColor: `color-mix(in srgb, var(--accent) ${PRESENCE_PERCENT}%, transparent)`,
                }}
              />
              {t["growth.diary.hasEntry"]}
            </>
          ) : (
            <>
              {t["growth.diary.heatmapLess"]}
              {legend.map((percent) => (
                <span
                  key={percent}
                  className="h-2.5 w-2.5 rounded-[2px]"
                  style={{ backgroundColor: `color-mix(in srgb, var(--accent) ${percent}%, transparent)` }}
                />
              ))}
              {t["growth.diary.heatmapMore"]}
            </>
          )}
        </span>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[620px]">
          <div
            className="grid gap-[3px]"
            style={{ gridTemplateColumns: `repeat(${model.weeks}, minmax(0, 1fr))` }}
          >
            {model.monthLabels.map((month) => (
              <span
                key={month.start}
                className="truncate text-meta leading-4 text-faint"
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
                    title={cell.isToday ? t["growth.view.today"] : undefined}
                    className={`aspect-square w-full rounded-[3px] ${cell.isToday ? "" : "bg-hover/40"}`}
                    style={cell.isToday ? { backgroundColor: "var(--emphasis)" } : undefined}
                  />
                );
              }
              const entry = cell.entry;
              const detail = entry.chars === null
                ? `${entry.date} · ${t["growth.diary.hasEntry"]}`
                : `${entry.date} · ${t["growth.diary.chars"].replace("{count}", String(entry.chars))}`;
              const revealClass = revealed ? "diary-cell-in" : "diary-cell-pending";
              const cellStyle: CSSProperties = {
                backgroundColor: cell.isToday
                  ? "var(--emphasis)"
                  : fillColor(entry.chars, model.maxChars),
                ...(revealed ? { animationDelay: `${cell.week * 6 + cell.day}ms` } : {}),
              };
              if (locked || !onOpenEntry || !isSummary(entry)) {
                return (
                  <div
                    key={cell.key}
                    title={detail}
                    aria-label={detail}
                    className={`aspect-square w-full rounded-[3px] ${revealClass}`}
                    style={cellStyle}
                  />
                );
              }
              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => onOpenEntry(entry)}
                  title={`${detail}\n${plainTextExcerpt(entry.preview, 60)}`}
                  aria-label={`${detail} ${plainTextExcerpt(entry.preview, 40)}`}
                  className={`aspect-square w-full rounded-[3px] border-0 p-0 transition-[filter] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)] ${revealClass}`}
                  style={cellStyle}
                />
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
