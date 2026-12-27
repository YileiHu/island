import { animateViewEntrance } from "../lib/motion";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "../i18n";
import Button from "./Button";
import { dateKey, parseDateKey } from "../lib/dates";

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
  const weekStart = lang === "zh" ? 1 : 0;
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
      className="select-none"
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
          variant="ghost"
          size="icon-sm"
          title={prevLabel}
          onClick={() => shift(-1)}
        >
          <ChevronLeft size={15} />
        </Button>
        <div className="flex flex-1 justify-center">
          {view === "years" ? (
            <span className="px-2 py-0.5 text-body font-medium text-primary tabular-nums">
              {yearRange}
            </span>
          ) : (
            <button
              type="button"
              aria-label={view === "months" ? `${t["date.pickYear"]} · ${yearLabel}` : undefined}
              onClick={() => (view === "days" ? setView("months") : openYears())}
              data-state-layer
              className="inline-flex items-center gap-1 rounded-chip px-2 py-0.5 text-body font-medium tabular-nums text-primary transition-colors"
            >
              {view === "days" ? label : yearLabel}
              {onMonthSelect && <ChevronDown size={14} className="text-tertiary" />}
            </button>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          title={nextLabel}
          onClick={() => shift(1)}
        >
          <ChevronRight size={15} />
        </Button>
      </div>

      {view === "days" && onChange && (
        <div ref={grid} className="grid grid-cols-7">
          {weekdays.map((name, i) => (
            <div key={`w${i}`} className="flex h-6 items-center justify-center text-caption text-tertiary">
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
                <button
                  type="button"
                  disabled={isDisabled}
                  aria-label={key}
                  aria-current={isToday ? "date" : undefined}
                  aria-pressed={isSelected}
                  onClick={() => onChange(key)}
                  className={`flex h-8 w-8 items-center justify-center rounded-full text-control tabular-nums transition-colors ${
                    isDisabled
                      ? "cursor-not-allowed text-faint opacity-40"
                      : isSelected
                        ? "bg-accent font-medium text-on-accent"
                        : isToday
                          ? "relative text-[var(--accent-text)] hover:bg-[var(--accent-muted)] after:absolute after:bottom-0.5 after:size-1 after:rounded-full after:bg-current"
                          : outsideMonth
                            ? "text-faint hover:bg-[var(--accent-muted)] hover:text-primary"
                            : "text-secondary hover:bg-[var(--accent-muted)] hover:text-primary"
                  }`}
                >
                  {date.getDate()}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {view === "months" && (
        <div ref={grid} className="grid grid-cols-3 gap-1">
          {Array.from({ length: 12 }, (_, month) => {
            const key = `${cursor.year}-${String(month + 1).padStart(2, "0")}`;
            const isSelected = value?.slice(0, 7) === key;
            const isCurrent = todayKey.slice(0, 7) === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  if (onMonthSelect) {
                    onMonthSelect(cursor.year, month);
                    return;
                  }
                  setCursor((current) => ({ ...current, month }));
                  setView("days");
                }}
                className={`flex h-9 items-center justify-center rounded-control text-control tabular-nums transition-colors ${
                  isSelected
                    ? "bg-accent font-medium text-on-accent"
                    : isCurrent
                      ? "bg-[var(--accent-muted)] text-[var(--accent-text)] hover:bg-accent hover:text-on-accent"
                      : "text-secondary hover:bg-[var(--accent-muted)] hover:text-primary"
                }`}
              >
                {new Date(cursor.year, month, 1).toLocaleDateString(locale, { month: "short" })}
              </button>
            );
          })}
        </div>
      )}

      {view === "years" && (
        <div ref={grid} className="grid grid-cols-3 gap-1">
          {Array.from({ length: 12 }, (_, index) => {
            const year = cursor.year + index;
            const isSelected = value?.slice(0, 4) === String(year);
            const isCurrent = todayKey.slice(0, 4) === String(year);
            return (
              <button
                key={year}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  setCursor((current) => ({ ...current, year }));
                  setView("months");
                }}
                className={`flex h-9 items-center justify-center rounded-control text-control tabular-nums transition-colors ${
                  isSelected
                    ? "bg-accent font-medium text-on-accent"
                    : isCurrent
                      ? "bg-[var(--accent-muted)] text-[var(--accent-text)] hover:bg-accent hover:text-on-accent"
                      : "text-secondary hover:bg-[var(--accent-muted)] hover:text-primary"
                }`}
              >
                {year}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
