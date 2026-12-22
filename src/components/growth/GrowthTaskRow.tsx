import { menuGroups } from "../../lib/menuGroups";
import { useContext } from "react";
import { ObjectActions } from "../../lib/useObjectActions";
import { Check, RotateCcw, Trash2 } from "lucide-react";
import { PropertiesIcon } from "../../lib/objectLinks";
import Spinner from "../Spinner";
import Badge from "../Badge";
import ItemRow from "../ItemRow";
import { useT } from "../../i18n";
import type { Translation } from "../../i18n/zh";
import { daysUntil, localDateFromStamp, parseDateKey } from "../../lib/dates";
import { isTaskOverdue, taskDateRange } from "../../lib/taskDates";
import type { PaletteColor } from "../../lib/colors";
import type { GrowthTask } from "../../shared/models";

function formatDay(value: string, lang: string): string {
  const date = parseDateKey(value);
  if (!date) return value;
  return date.toLocaleDateString(lang === "zh" ? "zh-CN" : "en-US", {
    month: "short",
    day: "numeric",
    weekday: "short",
  });
}

/**
 * Yesterday/today/tomorrow and "in N days" for the near window (up to three
 * days ahead); anything further away keeps a real date so a task can't read as
 * imminent when it isn't.
 */
function dayLabel(value: string, lang: string, t: Translation): string {
  const offset = daysUntil(value);
  if (offset === null) return value;
  if (offset === -1) return t["date.yesterday"];
  if (offset === 0) return t["date.today"];
  if (offset === 1) return t["date.tomorrow"];
  if (offset >= 2 && offset <= 3) {
    return t["date.inDays"].replace("{count}", String(offset));
  }
  return formatDay(value, lang);
}

interface Props {
  task: GrowthTask;
  /** Domain palette of the linked capability; only read when `showCapability`. */
  palette?: PaletteColor;
  /** The overview names the capability; a capability's own task list does not. */
  showCapability?: boolean;
  /** A completed row shows when it was finished instead of its date range. */
  showCompletedDate?: boolean;
  /** This row's complete/reopen call is in flight. */
  toggling?: boolean;
  onOpen: () => void;
  onToggle: () => void;
  onDelete: () => void;
}

/**
 * One task row, shared by the overview card and a capability's related list.
 * The checkbox lives inside the standard row (its click does not open the
 * dialog), editing is a row click, and complete/reopen/delete are right-click
 * actions — rows never grow trailing buttons.
 */
export default function GrowthTaskRow({
  task,
  palette,
  showCapability = false,
  showCompletedDate = true,
  toggling = false,
  onOpen,
  onToggle,
  onDelete,
}: Props) {
  const { t, lang } = useT();
  const actions = useContext(ObjectActions);
  const completed = task.completedAt !== null;
  const range = taskDateRange(task);
  const overdue = !completed && isTaskOverdue(task);
  const toggleLabel = completed ? t["growth.tasks.reopen"] : t["growth.tasks.complete"];
  const rangeLabel =
    range === null
      ? null
      : range.start === range.end
        ? dayLabel(range.start, lang, t)
        : `${dayLabel(range.start, lang, t)} – ${dayLabel(range.end, lang, t)}`;

  const dateText = completed && showCompletedDate ? localDateFromStamp(task.completedAt) : rangeLabel;
  const capability = showCapability ? task.capability : null;
  return (
    <ItemRow
      onPrimaryClick={onOpen}
      tooltip={task.notes.trim() || task.title}
      menuItems={menuGroups([
        {
          label: t["properties.open"],
          icon: <PropertiesIcon size={14} />,
          onClick: onOpen,
        },
        {
          label: toggleLabel,
          icon: completed ? <RotateCcw size={14} /> : <Check size={14} />,
          onClick: onToggle,
        },
      ], actions?.taskMenu(task) ?? [], [
        {
          label: t["menu.delete"],
          icon: <Trash2 size={14} />,
          danger: true,
          onClick: onDelete,
        },
      ])}
      leading={
        <button
          type="button"
          aria-pressed={completed}
          aria-disabled={toggling}
          aria-label={toggleLabel}
          data-tooltip={toggleLabel}
          onClick={(event) => {
            event.stopPropagation();
            if (!toggling) onToggle();
          }}
          aria-busy={toggling}
          className="group/check -my-0.5 flex size-6 shrink-0 items-center justify-center rounded-chip"
        >
          <span className={`relative flex size-[18px] items-center justify-center rounded-chip border transition-colors ${
            toggling
              ? "border-accent text-[var(--accent-text)]"
              : completed
                ? "border-success/50 bg-success/10 text-success"
                : "border-strong text-transparent group-hover/check:border-accent group-hover/check:text-[var(--accent-text)]"
          }`}>
            {toggling && !completed && (
              <span className="motion-ripple pointer-events-none absolute inset-[-4px] rounded-full border border-[var(--accent)]" />
            )}
            {toggling ? <Spinner size={12} className="motion-reduce:animate-none" /> : <Check size={12} strokeWidth={2.5} />}
          </span>
        </button>
      }
      title={(
        <span className="flex min-w-0 flex-col gap-1">
          <span className={completed ? "truncate text-muted line-through" : "line-clamp-2 whitespace-normal break-words text-primary"}>
            {task.title}
          </span>
          {(capability || dateText) && (
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              {dateText && (
                <span className={`whitespace-normal text-caption tabular-nums ${overdue ? "text-danger" : "text-tertiary"}`}>
                  {dateText}
                </span>
              )}
              {capability && (
                <Badge palette={completed ? undefined : palette} className="max-w-full">
                  <span className="truncate">{capability.name}</span>
                </Badge>
              )}
            </span>
          )}
        </span>
      )}
    />
  );
}
