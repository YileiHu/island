import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays } from "lucide-react";
import { useT } from "../i18n";
import type { GalleryTimeline } from "../shared/models";
import Button from "./Button";
import { DropdownMenu } from "./DropdownMenu";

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
  const shortMonths = useMemo(() => {
    const format = new Intl.DateTimeFormat(locale, { month: "short" });
    return Array.from({ length: 12 }, (_, i) => format.format(new Date(2000, i, 1)));
  }, [locale]);
  const unknown = counts.get("unknown");
  const cells = Array.from({ length: 12 }, (_, index) => {
    const key = year + "-" + String(index + 1).padStart(2, "0");
    return { key, count: counts.get(key) ?? 0, index };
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
    <Button ref={anchor} variant="ghost" size={compact ? "icon-sm" : "xs"} active={open}
      title={title} aria-label={title} aria-haspopup="dialog" aria-expanded={open}
      onClick={() => {
        setYear(current === "unknown" ? years[0] ?? "" : current.slice(0, 4));
        setOpen(true);
      }}>
      <CalendarDays size={15} />{!compact && label(current)}
    </Button>
    <DropdownMenu open={open} anchorRef={anchor} onClose={close} side="top" keyboard
      className="w-96 max-w-[calc(100vw-1rem)]">
      <div role="dialog" aria-label={t["gallery.jumpMonth"]} className="p-2 tabular-nums"
        onKeyDown={event => {
          if (event.key !== "Tab") return;
          const buttons = event.currentTarget.querySelectorAll('button:enabled:not([tabindex="-1"])');
          if (event.target === buttons[event.shiftKey ? 0 : buttons.length - 1]) {
            event.preventDefault();
            close();
          }
        }}>
        {years.length > 0 && <div className="flex gap-3">
          <div className="flex max-h-56 shrink-0 flex-col gap-1 overflow-y-auto">
            {years.map(value => <Button key={value} variant="ghost" size="xs" active={year === value}
              ref={year === value ? selectedYear : undefined} tabIndex={year === value ? 0 : -1}
              aria-pressed={year === value} onClick={() => setYear(value)}>{value}</Button>)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex h-7 items-center justify-between px-1">
              <span className="text-section font-medium text-primary">{year}</span>
              <span className="text-caption text-secondary">{cells.reduce((sum, cell) => sum + cell.count, 0).toLocaleString(locale)}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {cells.map(({ key, count, index }) => <Button key={key} variant="ghost" size="xs"
                disabled={!count} aria-current={current === key ? "date" : undefined}
                className={`h-14 min-w-0 flex-col !gap-0 !px-0 enabled:hover:!border-strong ${current === key ? "!border-accent" : ""}`}
                style={count ? { backgroundColor: `rgb(var(--accent-rgb) / ${0.04 + 0.18 * Math.sqrt(count / peak)})` } : undefined}
                onClick={() => choose(key)}>
                <span className="text-control text-primary">{shortMonths[index]}</span>
                <span className="text-caption text-secondary">{count || "—"}</span>
              </Button>)}
            </div>
          </div>
        </div>}
        {unknown && <Button variant="ghost" size="xs" active={current === "unknown"}
          className="mt-2 w-full !justify-between" onClick={() => choose("unknown")}>
          {t["gallery.source.unknown"]}<span>{unknown.toLocaleString(locale)}</span>
        </Button>}
      </div>
    </DropdownMenu>
  </>;
}
