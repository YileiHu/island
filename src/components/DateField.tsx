import { useRef, useState, type ReactNode, type RefObject } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import { DropdownMenu } from "./DropdownMenu";
import Button from "./Button";
import DateCalendar from "./DateCalendar";
import { CONTROL_CLASSES } from "./Input";
import { useT } from "../i18n";
import { addDays, dateKey } from "../lib/dates";

interface Props {
  /** `YYYY-MM-DD`, or "" when unset. */
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  allowClear?: boolean;
}

/**
 * Date input that uses the app's own calendar instead of the native picker, so
 * it matches the control styling everywhere (growth forms, modals, settings).
 */
export default function DateField({
  value,
  onChange,
  placeholder,
  className = "",
  allowClear = true,
}: Props) {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);

  const today = new Date();
  const presets = [
    { label: t["date.today"], value: dateKey(today) },
    { label: t["date.tomorrow"], value: dateKey(addDays(today, 1)) },
    { label: t["date.nextWeek"], value: dateKey(addDays(today, 7)) },
  ];
  if (allowClear) presets.push({ label: t["date.clear"], value: "" });

  const close = () => {
    anchorRef.current?.focus({ preventScroll: true });
    setOpen(false);
  };

  const choose = (date: string) => {
    close();
    onChange(date);
  };

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={`theme-hover ${CONTROL_CLASSES} flex w-full items-center gap-2 text-left tabular-nums hover:border-strong ${className}`}
      >
        <CalendarDays size={14} className="flex-shrink-0 text-faint" />
        <span className={`min-w-0 flex-1 truncate ${value ? "text-primary" : "text-muted"}`}>
          {value || placeholder || t["date.placeholder"]}
        </span>
        <ChevronDown size={14} className="shrink-0 text-muted" />
      </button>

      <CalendarPopover open={open} anchorRef={anchorRef} onClose={close} label={t["date.pick"]}>
        {/* Header plus weekdays and six weeks, even in shorter months. */}
        <div className="min-h-64">
          <DateCalendar value={value || null} onChange={choose} />
        </div>
        <div className={`mt-3 grid gap-2 ${
          !allowClear ? "grid-cols-3" : lang === "en" ? "grid-cols-2" : "grid-cols-2 min-[332px]:grid-cols-4"
        }`}>
          {presets.map(preset => (
            <Button
              key={preset.label}
              variant={preset.value ? "secondary" : "ghost"}
              size="xs"
              onClick={() => choose(preset.value)}
            >
              {preset.label}
            </Button>
          ))}
        </div>
      </CalendarPopover>
    </>
  );
}

/** Shared anchor, dismissal and keyboard handling for the calendar grids. */
export function CalendarPopover({ open, anchorRef, onClose, label, children }: {
  open: boolean;
  anchorRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <DropdownMenu
      open={open}
      anchorRef={anchorRef}
      onClose={onClose}
      keyboard
      padding="none"
      className="w-80 max-w-[calc(100vw-1rem)]"
    >
      <div
        role="dialog"
        aria-label={label}
        className="p-4"
        onKeyDown={event => {
          if (event.key === "Tab") {
            event.preventDefault();
            onClose();
          }
        }}
      >
        {children}
      </div>
    </DropdownMenu>
  );
}
