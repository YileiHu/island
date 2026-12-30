import { useMemo, useState, type CSSProperties } from "react";
import { Star } from "lucide-react";
import { useT } from "../../i18n";
import { dateLabel } from "../../lib/dates";
import type { DiaryDay, DiaryMonth } from "../../lib/diaryHeat";
import { preloadOnHover } from "../../lib/documentPreload";
import { plainTextExcerpt } from "../../lib/growth";
import { useContextMenu } from "../../lib/useContextMenu";
import type { DiaryEntrySummary, GrowthTask } from "../../shared/models";
import Button from "../Button";
import type { MenuItem } from "../ContextMenu";
import { Skeleton } from "../Skeleton";
import { InkCircle, InkUnderline } from "./TodayInk";
import desk from "./TodayDesk.module.css";
import styles from "./GrowthDiaryArchive.module.css";

const directions: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

interface Props {
  month: DiaryMonth;
  pending: boolean;
  showSkeleton: boolean;
  today: string;
  currentDate: string;
  highlightStars: boolean;
  names: ReadonlyMap<string, string>;
  tasksByDay: ReadonlyMap<string, GrowthTask[]>;
  opening: string | null;
  onChoose: (day: DiaryDay) => void;
  menuItems: (entry: DiaryEntrySummary) => MenuItem[];
}

/** One tab stop for the whole month. Read the marginal note by pointing or
 * moving focus, and only turn the page on an explicit click or Enter. */
export default function DiaryMonthMap({
  month, pending, showSkeleton, today, currentDate, highlightStars, names, tasksByDay, opening, onChoose, menuItems,
}: Props) {
  const { t, lang } = useT();
  const { onContextMenu } = useContextMenu();
  const [inspected, setInspected] = useState<string | null>(null);
  const weekdays = useMemo(() => month.firstWeek.map(date =>
    dateLabel(date, lang, { weekday: "short" })), [month.firstWeek, lang]);
  const monthTitle = useMemo(() => dateLabel(month.key + "-01", lang,
    { month: "long", year: "numeric" }), [month.key, lang]);
  const readable = month.days.filter((day): day is DiaryDay => !!day && !day.future);
  const marked = highlightStars && month.stars > 0;
  const preview = readable.find(day => day.date === inspected)
    ?? (marked ? readable.find(day => day.starred) : undefined)
    ?? readable.find(day => day.date === currentDate)
    ?? readable.find(day => day.date === today)
    ?? readable.find(day => day.entry)
    ?? readable[0];
  const countLabel = (entry: DiaryEntrySummary) =>
    t["growth.diary.chars"].replace("{count}", entry.chars.toLocaleString(lang));
  const caption = (day: DiaryDay) => {
    if (!day.entry) return day.date === today ? t["growth.diary.startToday"] : t["growth.diary.supplement"];
    return [names.get(day.date), countLabel(day.entry), day.starred && t["growth.diary.star"]].filter(Boolean).join(" · ");
  };
  const previewTasks = preview && tasksByDay.get(preview.date)?.length;
  return (
    <>
      <div className={`${styles.weekdays} text-caption`} aria-hidden>
        {weekdays.map(label => <span key={label}>{label}</span>)}
      </div>
      <div className={styles.grid} role="group" aria-label={monthTitle}
        aria-busy={pending || !!opening}>
        {month.days.map((day, index) => {
          if (!day) return <span key={index} aria-hidden />;
          const { date, entry, future, starred } = day;
          const isToday = date === today;
          const number = (
            <time dateTime={date} className={desk.day}>
              {Number(date.slice(-2))}
              {isToday && <InkCircle className={desk.dayMark} />}
              {!isToday && date === currentDate && <InkUnderline className={styles.monthLine} />}
            </time>
          );
          if (future) return <div key={date} className={styles.mutedDay}>{number}</div>;
          return (
            <Button
              {...preloadOnHover(entry ? { kind: "note" } : null)}
              key={date} variant="plain" size="xs" className={styles.cell}
              data-date={date} data-written={pending ? undefined : !!entry} data-starred={starred || undefined}
              data-dim={highlightStars && !!entry && !starred || undefined}
              data-current={currentDate === date || undefined}
              aria-current={isToday ? "date" : undefined}
              aria-label={[date, isToday && t["date.today"], !pending && caption(day)].filter(Boolean).join(" · ")}
              aria-haspopup={entry ? "menu" : undefined}
              style={{ "--ink": day.ink } as CSSProperties}
              disabled={pending || !!opening}
              tabIndex={preview?.date === date ? 0 : -1}
              onPointerEnter={() => setInspected(date)}
              onFocus={() => setInspected(date)}
              onKeyDown={event => {
                const offset = directions[event.key];
                if (!offset || event.altKey || event.metaKey || event.ctrlKey) return;
                event.preventDefault();
                event.stopPropagation();
                const next = month.days[index + offset];
                if (next && !next.future) {
                  event.currentTarget.parentElement?.querySelector<HTMLElement>(`[data-date="${next.date}"]`)?.focus();
                }
              }}
              onClick={() => onChoose(day)}
              onContextMenu={entry ? event => onContextMenu(event, menuItems(entry)) : undefined}
            >
              {number}
              {starred && <Star aria-hidden className={styles.star} fill="currentColor" />}
            </Button>
          );
        })}
      </div>
      <div className={styles.note} aria-busy={pending}>
        {pending && showSkeleton && <Skeleton className={styles.pendingNote} />}
        <div className={styles.preview}>
          {!pending && preview && <>
            <div className="flex min-w-0 items-center gap-2 text-caption tabular-nums text-tertiary">
              <time dateTime={preview.date} className="shrink-0 font-medium text-secondary">
                {dateLabel(preview.date, lang, { month: "short", day: "numeric", weekday: "short" })}
              </time>
              {preview.entry && <span className="shrink-0">{countLabel(preview.entry)}</span>}
              {!!previewTasks && <span className="truncate">{t["growth.diary.taskCount"].replace("{count}", String(previewTasks))}</span>}
              {preview.entry && <span aria-hidden className={desk.leader} />}
              {preview.entry && <span className={styles.menuHint}>{t["menu.contextHint"]}</span>}
            </div>
            <p className="mt-1 truncate text-body text-secondary">
              {preview.entry
                ? [names.get(preview.date), plainTextExcerpt(preview.entry.preview, 140)].filter(Boolean).join("　") || preview.entry.title
                : preview.date === today ? t["growth.diary.todayHint"] : t["growth.diary.blankHint"]}
            </p>
          </>}
        </div>
      </div>
    </>
  );
}
