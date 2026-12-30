import { memo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "../../i18n";
import { monthLabel } from "../../lib/dates";
import type { DiaryMonth } from "../../lib/diaryHeat";
import { isDiaryDate } from "../../shared/diary";
import { InkUnderline } from "./TodayInk";
import Button from "../Button";
import SelectButton from "../SelectButton";
import styles from "./GrowthDiaryArchive.module.css";

/** Keep the digits and the two rules in a single coordinate system. */
export function DiaryYearStamp({ year, years, onTurn }: {
  year: number;
  years: number[];
  onTurn: (year: number) => void;
}) {
  const { t } = useT();
  // Arrows also reach years with no entries. The stamp skips straight to a known year.
  const older = year - 1;
  const newer = year + 1;
  const label = (value: number) => t["growth.diary.year"].replace("{year}", String(value));
  return (
    <div className={`${styles.year} flex shrink-0 items-center`}>
      <Button variant="plain" size="icon-xs" disabled={!isDiaryDate(`${older}-01-01`)}
        title={`${t["date.prevYear"]} · ${label(older)}`} onClick={() => onTurn(older)}>
        <ChevronLeft size={16} />
      </Button>
      <div className={styles.stamp} aria-live="polite">
        <svg key={year} aria-hidden focusable="false" viewBox="0 0 80 80" fill="none"
          stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="40" cy="40" r="37" strokeWidth="1.6" strokeDasharray="81 2 6 1 23 1 34 2 80 2" />
          <circle cx="40" cy="40" r="33.5" strokeWidth=".8" />
          <path d="M14 28h52M14 51h52" />
          <text x="40" y="39.5" dy=".35em" textAnchor="middle" fontSize="18"
            fill="currentColor" stroke="none">{year}</text>
          <path d="M26 21q5-3 9 1 1-5 7-6m2 5q3-1 6 1 1-3 5-3" strokeWidth="1.5" />
          <path d="M17 56q7-3 15 0t15 0 16 0M22 61q4-2 10 0t15 0 11-1M28 65q2 0 5 1t13 0l6-1" />
        </svg>
        {years.length > 1 ? (
          <SelectButton
            className={styles.pickYear} align="right" keyboard
            value={String(year)}
            options={years.map(value => ({ value: String(value), label: String(value), title: label(value) }))}
            ariaLabel={`${t["growth.diary.selectYear"]} · ${label(year)}`}
            onChange={value => onTurn(Number(value))}
          />
        ) : (
          <time dateTime={String(year)} aria-label={label(year)}>{year}</time>
        )}
      </div>
      <Button variant="plain" size="icon-xs" disabled={newer > years[0]}
        title={`${t["date.nextYear"]} · ${label(newer)}`} onClick={() => onTurn(newer)}>
        <ChevronRight size={16} />
      </Button>
    </div>
  );
}

// Round line caps make dots of the original diameter. Batch dates that use
// the same ink so an empty year needs twelve paths instead of 365 circles.
const MonthDots = memo(function MonthDots({ month, highlightStars }: {
  month: DiaryMonth;
  highlightStars: boolean;
}) {
  const dots = new Map<string, { path: string; diameter: number; opacity: number }>();
  month.days.forEach((day, index) => {
    if (!day) return;
    const ink = highlightStars && day.starred ? "var(--accent-text)"
      : day.ink ? `color-mix(in srgb, ${day.ink} 76%, var(--accent-text))`
      : `rgb(var(--c-tertiary) / ${day.future ? .14 : .32})`;
    const group = dots.get(ink) ?? {
      path: "", diameter: day.entry ? 4 : 3.1, opacity: day.entry && highlightStars && !day.starred ? .3 : 1,
    };
    group.path += `M${index % 7 * 5 + 2} ${Math.floor(index / 7) * 5 + 2}h.01`;
    dots.set(ink, group);
  });
  return (
    <svg viewBox="0 0 34 29" fill="none" strokeLinecap="round" aria-hidden focusable="false">
      {Array.from(dots, ([ink, { path, diameter, opacity }]) => (
        <path key={ink} d={path} stroke={ink} strokeWidth={diameter} opacity={opacity} />
      ))}
    </svg>
  );
});

/** A year at the foot of the sheet. Every dot occupies the exact weekday
 * and week it will have when the reader opens that month. */
export const DiaryMonthIndex = memo(function DiaryMonthIndex({ months, selected, pending, highlightStars, onSelect }: {
  months: DiaryMonth[];
  selected: string;
  pending: boolean;
  highlightStars: boolean;
  onSelect: (key: string) => void;
}) {
  const { t, lang } = useT();
  return (
    <nav className={styles.yearStrip} aria-label={t["growth.diary.selectMonth"]} aria-busy={pending}>
      {months.map(month => {
        const current = month.key === selected;
        const unavailable = !month.written && !month.blank;
        const count = highlightStars
          ? t["growth.diary.starDays"].replace("{count}", String(month.stars))
          : t["growth.diary.writtenDays"].replace("{count}", String(month.written));
        const detail = pending ? monthLabel(month.key, lang) : [monthLabel(month.key, lang), count,
          t["growth.diary.blankDays"].replace("{count}", String(month.blank))].join(" · ");
        return (
          <Button key={month.key} variant="plain" size="xs" title={detail} aria-label={detail}
            aria-current={current ? "true" : undefined} disabled={pending || unavailable}
            onClick={() => onSelect(month.key)}>
            <MonthDots month={month} highlightStars={highlightStars} />
            <span className="relative">
              {monthLabel(month.key, lang, "short")}
              {current && <InkUnderline className={styles.monthLine} />}
            </span>
          </Button>
        );
      })}
    </nav>
  );
});
