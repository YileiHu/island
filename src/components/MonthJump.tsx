import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Images } from "lucide-react";
import { useT } from "../i18n";
import { monthLabel } from "../lib/dates";
import { useSectionEntrance } from "../lib/useSectionEntrance";
import type { GalleryTimeline } from "../shared/models";
import Button from "./Button";
import DiamondRule from "./DiamondRule";
import { DropdownMenu } from "./DropdownMenu";
import desk from "./Desk.module.css";
import styles from "./Calendar.module.css";

export default function MonthJump({ months, current, label, compact, jump }: {
  months: GalleryTimeline["months"];
  current: string;
  label: (month: string) => string;
  compact: boolean;
  jump: (month: string) => void;
}) {
  const { t, lang } = useT();
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState("");
  const selectedYear = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => selectedYear.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);
  const { years, counts } = useMemo(() => {
    const counts = new Map(months.map(row => [row.month, row.count]));
    // The catalog returns newest first, independent of the grid direction.
    const years = [...new Set(months.filter(row => row.month !== "unknown").map(row => row.month.slice(0, 4)))];
    return { years, counts };
  }, [months]);
  const locale = lang === "zh" ? "zh-CN" : "en";
  const page = useSectionEntrance(open, years.indexOf(year));
  const unknown = counts.get("unknown");
  const cells = Array.from({ length: 12 }, (_, index) => {
    const key = year + "-" + String(index + 1).padStart(2, "0");
    return { key, count: counts.get(key) ?? 0 };
  });
  const peak = Math.max(1, ...cells.map(cell => cell.count));
  const close = () => {
    setOpen(false);
    anchor.current?.focus({ preventScroll: true });
  };
  const choose = (key: string) => {
    close();
    jump(key);
  };
  const title = t["gallery.jumpMonth"] + " · " + label(current);
  return <>
    <Button ref={anchor} variant="ghost" size={compact ? "icon-sm" : "xs"} active={open} className="tabular-nums"
      title={title} aria-label={title} aria-haspopup="dialog" aria-expanded={open}
      onClick={() => {
        setYear(current === "unknown" ? years[0] ?? "" : current.slice(0, 4));
        setOpen(true);
      }}>
      <CalendarDays size={15} className="text-[var(--accent-text)]" />{!compact && label(current)}
    </Button>
    <DropdownMenu open={open} anchorRef={anchor} onClose={close} side="top" keyboard
      padding="none" className="w-96 max-w-[calc(100vw-1rem)] p-2">
      <div role="dialog" aria-label={t["gallery.jumpMonth"]}
        className={`${desk.materials} ${desk.stock} ${styles.jump} rounded-control tabular-nums`}
        onKeyDown={event => {
          if (event.key !== "Tab") return;
          const buttons = event.currentTarget.querySelectorAll('button:enabled:not([tabindex="-1"])');
          if (event.target === buttons[event.shiftKey ? 0 : buttons.length - 1]) {
            event.preventDefault();
            close();
          }
        }}>
        {years.length > 0 && <div className="flex gap-3">
          <div className={`${styles.years} flex max-h-56 shrink-0 flex-col gap-1 overflow-y-auto rounded-control p-1`}>
            {years.map(value => <Button key={value} variant="plain" size="xs"
              ref={year === value ? selectedYear : undefined} tabIndex={year === value ? 0 : -1}
              aria-pressed={year === value} onClick={() => setYear(value)}>{value}</Button>)}
          </div>
          <div ref={page} className="min-w-0 flex-1">
            <div className="mb-2 flex h-7 items-center gap-3 px-1">
              <span className={styles.heading} aria-live="polite">{year}</span>
              <DiamondRule mirror />
              <span className="inline-flex items-center gap-1.5 text-caption font-medium text-secondary">
                <Images size={14} aria-hidden />
                {cells.reduce((sum, cell) => sum + cell.count, 0).toLocaleString(locale)}
              </span>
            </div>
            <div data-grid="months" className="grid grid-cols-4 gap-1.5">
              {cells.map(({ key, count }) => <Button key={key} variant="plain" size="xs"
                disabled={!count} aria-current={current === key ? "date" : undefined} aria-pressed={current === key}
                className="h-14 min-w-0 flex-col"
                style={count && current !== key ? { backgroundColor: `rgb(var(--accent-rgb) / ${0.04 + 0.18 * Math.sqrt(count / peak)})` } : undefined}
                onClick={() => choose(key)}>
                <span className="font-medium">{monthLabel(key, lang, "short")}</span>
                <span className="max-w-full truncate text-meta opacity-80">{count ? count.toLocaleString(locale) : "—"}</span>
              </Button>)}
            </div>
          </div>
        </div>}
        {!!unknown && <Button variant="ghost" size="xs" active={current === "unknown"}
          className={`${years.length ? "mt-2" : ""} w-full !justify-between`} onClick={() => choose("unknown")}>
          {t["gallery.source.unknown"]}<span>{unknown.toLocaleString(locale)}</span>
        </Button>}
      </div>
    </DropdownMenu>
  </>;
}
