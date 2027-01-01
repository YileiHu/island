import { useWeekStart } from "../lib/useWeekStart";
import { animateViewEntrance } from "../lib/motion";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "../i18n";
import Button from "./Button";
import DiamondRule from "./DiamondRule";
import { dateKey, monthLabel, parseDateKey } from "../lib/dates";
import desk from "./Desk.module.css";
import styles from "./Calendar.module.css";

type CalendarView = "days" | "months" | "years";

type Props = { value: string | null } & ({
  onChange: (key: string) => void;
  onMonthSelect?: never;
  /** Dates the picker must not offer (e.g. days that already have a diary). */
  disabledDates?: ReadonlySet<string>;
} | {
  /** Start at the existing month grid and commit a zero-based month without picking a day. */
  onMonthSelect: (year: number, month: number) => void;
  onChange?: never;
  disabledDates?: never;
});

/**
 * Month grid shared by every date picker in the app (task dates, growth
 * forms). Clicking the header drill-downs to the month grid and then the year
 * grid, so distant months need a few clicks instead of dozens. Styling follows
 * the semantic tokens, so it works in both themes.
 */
export default function DateCalendar({ value, onChange, onMonthSelect, disabledDates }: Props) {
  const { t, lang } = useT();
  const locale = lang === "zh" ? "zh-CN" : "en-US";
  const weekStart = useWeekStart();
  const today = new Date();
  const todayKey = dateKey(today);

  const [cursor, setCursor] = useState(() => {
    const base = (value ? parseDateKey(value) : null) ?? today;
    return { year: base.getFullYear(), month: base.getMonth() };
  });
  const initialView = onMonthSelect ? "months" : "days";
  const [view, setView] = useState<CalendarView>(initialView);

  const grid = useRef<HTMLDivElement>(null);
  const position = cursor.year * 12 + cursor.month;
  const previous = useRef({ view, position });
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { view, position };
    if (!grid.current) return;
    if (view !== before.view) {
      // The year label and the year cells unmount when changing levels.
      if (initialView === "months") {
        const index = view === "years" ? Math.floor(before.position / 12) - cursor.year : cursor.month;
        grid.current.querySelectorAll("button")[index]?.focus({ preventScroll: true });
      }
      return animateViewEntrance(grid.current, 0, 4);
    }
    if (position !== before.position) {
      return animateViewEntrance(grid.current, Math.sign(position - before.position) * 8, 0);
    }
  }, [position, view, initialView, cursor.year, cursor.month]);

  // Follow external changes (quick presets) and reset the navigation depth.
  useEffect(() => {
    const date = value ? parseDateKey(value) : null;
    if (!date) return;
    setView(initialView);
    setCursor((current) =>
      current.year === date.getFullYear() && current.month === date.getMonth()
        ? current
        : { year: date.getFullYear(), month: date.getMonth() },
    );
  }, [value, initialView]);

  const weekdays = useMemo(() => {
    const sunday = new Date(2024, 0, 7);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(sunday);
      d.setDate(sunday.getDate() + ((weekStart + i) % 7));
      return d.toLocaleDateString(locale, { weekday: "short" });
    });
  }, [locale, weekStart]);

  const cells = useMemo(() => {
    if (view !== "days") return [];
    const offset = (new Date(cursor.year, cursor.month, 1).getDay() - weekStart + 7) % 7;
    return Array.from({ length: 42 }, (_, index) =>
      new Date(cursor.year, cursor.month, 1 - offset + index),
    );
  }, [cursor, weekStart, view]);

  const label = new Date(cursor.year, cursor.month, 1).toLocaleDateString(locale, {
    year: "numeric",
    month: "long",
  });
  const yearLabel = new Date(cursor.year, 0, 1).toLocaleDateString(locale, {
    year: "numeric",
  });
  const yearRange = `${cursor.year}–${cursor.year + 11}`;
  const prevLabel = view === "days"
    ? t["date.prevMonth"]
    : view === "months"
      ? t["date.prevYear"]
      : t["date.prevYears"];
  const nextLabel = view === "days"
    ? t["date.nextMonth"]
    : view === "months"
      ? t["date.nextYear"]
      : t["date.nextYears"];

  const shift = (delta: number) => {
    if (view === "years") {
      setCursor((current) => ({ ...current, year: current.year + delta * 12 }));
      return;
    }
    if (view === "months") {
      setCursor((current) => ({ ...current, year: current.year + delta }));
      return;
    }
    const next = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: next.getFullYear(), month: next.getMonth() });
  };

  const openYears = () => {
    setCursor((current) => ({
      ...current,
      year: Math.floor(current.year / 12) * 12,
    }));
    setView("years");
  };

  return (
    <div
      className={`${desk.materials} ${desk.stock} ${styles.calendar} mx-auto w-full max-w-sm select-none rounded-control tabular-nums`}
      data-picker={initialView}
      onKeyDown={event => {
        if (view === "days" || !grid.current?.contains(event.target as Node)) return;
        const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[event.key];
        if (!delta) return;
        const cells = Array.from(grid.current.querySelectorAll("button"));
        const next = cells[cells.indexOf(event.target as HTMLButtonElement) + delta];
        // Let the popover's menu navigation reach the header at the edges.
        if (!next) return;
        event.preventDefault();
        event.stopPropagation();
        next.focus();
      }}
    >
      <div className="mb-2 flex items-center gap-1">
        <Button
          type="button"
          variant="plain"
          size="icon-sm"
          title={prevLabel}
          onClick={() => shift(-1)}
        >
          <ChevronLeft size={15} />
        </Button>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
          <DiamondRule />
          {view === "years" ? (
            <span className={styles.heading}>
              {yearRange}
            </span>
          ) : (
            <Button
              type="button" variant="plain" size="xs"
              aria-label={view === "months" ? `${t["date.pickYear"]} · ${yearLabel}` : `${t["date.pickMonth"]} · ${label}`}
              onClick={() => (view === "days" ? setView("months") : openYears())}
              className={`${styles.heading} min-w-0 !shrink`}
            >
              <span className="truncate">{view === "days" ? label : yearLabel}</span>
              <ChevronDown size={13} className="shrink-0 text-tertiary" />
            </Button>
          )}
          <DiamondRule mirror />
        </div>
        <Button
          type="button"
          variant="plain"
          size="icon-sm"
          title={nextLabel}
          onClick={() => shift(1)}
        >
          <ChevronRight size={15} />
        </Button>
      </div>

      {view === "days" && onChange && (
        <div ref={grid} data-grid="days" className="grid grid-cols-7">
          {weekdays.map((name, i) => (
            <div key={`w${i}`} data-weekend={[0, 6].includes((weekStart + i) % 7)}
              className="mb-1 flex h-6 items-center justify-center text-caption font-medium text-tertiary">
              {name}
            </div>
          ))}
          {cells.map(date => {
            const key = dateKey(date);
            const outsideMonth = date.getMonth() !== cursor.month;
            const isSelected = key === value;
            const isToday = key === todayKey;
            const isDisabled = disabledDates?.has(key) ?? false;
            return (
              <div key={key} className="flex h-8 items-center justify-center">
                <Button
                  type="button" variant="plain" size="icon-sm"
                  data-outside={outsideMonth || undefined}
                  disabled={isDisabled}
                  aria-label={key}
                  aria-current={isToday ? "date" : undefined}
                  aria-pressed={isSelected}
                  onClick={() => onChange(key)}
                >
                  {date.getDate()}
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {view !== "days" && (
        <div ref={grid} data-grid={view} className="grid grid-cols-3 gap-1.5">
          {Array.from({ length: 12 }, (_, index) => {
            const years = view === "years";
            const year = years ? cursor.year + index : cursor.year;
            const key = years ? String(year) : `${year}-${String(index + 1).padStart(2, "0")}`;
            return (
              <Button
                key={key}
                type="button" variant="plain" size="xs"
                aria-pressed={value?.slice(0, key.length) === key}
                aria-current={todayKey.slice(0, key.length) === key ? "date" : undefined}
                onClick={() => {
                  if (years) {
                    setCursor(current => ({ ...current, year }));
                    setView("months");
                  } else if (onMonthSelect) {
                    onMonthSelect(year, index);
                  } else {
                    setCursor(current => ({ ...current, month: index }));
                    setView("days");
                  }
                }}
              >
                {years ? year : monthLabel(key, lang, "short")}
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
}
