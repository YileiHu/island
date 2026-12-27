import { menuGroups } from "../../lib/menuGroups";
import { useContext, type DragEventHandler } from "react";
import { ObjectActions } from "../../lib/useObjectActions";
import { CalendarDays, CalendarOff, Check, Flag, RotateCcw, Trash2 } from "lucide-react";
import { PropertiesIcon } from "../../lib/objectLinks";
import Spinner from "../Spinner";
import Badge from "../Badge";
import ItemRow from "../ItemRow";
import { useT } from "../../i18n";
import type { Translation } from "../../i18n/zh";
import { addDays, dateKey, daysUntil, localDateFromStamp, parseDateKey } from "../../lib/dates";
import { isTaskOverdue, shiftTaskRange, taskDateRange } from "../../lib/taskDates";
import type { PaletteColor } from "../../lib/colors";
import type { SelectionEdge } from "../../lib/selectionEdge";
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
  /** Show linked challenge badge when space allows (e.g. expanded drawer). */
  showChallenge?: boolean;
  /** Wide single-band layout used in the expanded drawer: notes snippet + right-aligned metadata. */
  wide?: boolean;
  /** A completed row shows when it was finished instead of its date range. */
  showCompletedDate?: boolean;
  /** Omit a date already stated by the day heading. */
  contextDate?: string;
  /** This row's complete/reopen call is in flight. */
  toggling?: boolean;
  /** Multi-select mode props for the expanded list view. */
  selectable?: boolean;
  checked?: boolean;
  selectionEdge?: SelectionEdge | null;
  onSelect?: (event: { shiftKey?: boolean }) => void;
  /** Optional quick reschedule handler (adds a context submenu on open tasks). */
  onReschedule?: (dates: { scheduledDate: string | null; dueDate: string | null }) => void;
  draggable?: boolean;
  onDragStart?: DragEventHandler<HTMLDivElement>;
  onOpen: () => void;
  onToggle: () => void;
  onDelete: () => void;
}

/**
 * One task row, shared by the Today drawer and a capability's / challenge's
 * related list. The checkbox lives inside the standard row (its click does not
 * open the dialog), editing is a row click, and complete/reopen/reschedule/
 * delete are right-click actions — rows never grow trailing buttons.
 */
export default function GrowthTaskRow({
  task,
  palette,
  showCapability = false,
  showChallenge = false,
  wide = false,
  showCompletedDate = true,
  contextDate,
  toggling = false,
  selectable = false,
  checked = false,
  selectionEdge = null,
  onSelect,
  onReschedule,
  draggable,
  onDragStart,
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

  const completedOn = completed && showCompletedDate ? localDateFromStamp(task.completedAt) : null;
  const dateText = completedOn
    ? (completedOn === contextDate ? null : completedOn)
    : (range && range.start === contextDate && range.end === contextDate ? null : rangeLabel);
  const completing = toggling && !completed;
  const capability = showCapability ? task.capability : null;
  const badgePalette = completed || !palette ? undefined
    : contextDate ? { name: palette.name, bg: `color-mix(in srgb, ${palette.bg} 55%, transparent)` } : palette;
  const challenge = showChallenge ? task.challenge : null;
  const notePreview = wide ? task.notes.trim().replace(/\s+/g, " ") : "";

  const rescheduleGroup =
    onReschedule && !completed
      ? [
          {
            label: t["growth.tasks.reschedule"],
            icon: <CalendarDays size={14} />,
            children: [
              {
                label: t["growth.tasks.rescheduleToday"],
                onClick: () => onReschedule(shiftTaskRange(task, dateKey(new Date()))),
              },
              {
                label: t["growth.tasks.rescheduleTomorrow"],
                onClick: () => onReschedule(shiftTaskRange(task, dateKey(addDays(new Date(), 1)))),
              },
              {
                label: t["growth.tasks.rescheduleNextWeek"],
                onClick: () => onReschedule(shiftTaskRange(task, dateKey(addDays(new Date(), 7)))),
              },
              ...(range
                ? [
                    {
                      label: t["growth.tasks.rescheduleClear"],
                      icon: <CalendarOff size={14} />,
                      onClick: () => onReschedule({ scheduledDate: null, dueDate: null }),
                    },
                  ]
                : []),
            ],
          },
        ]
      : [];

  return (
    <ItemRow
      draggable={draggable && !selectable}
      onDragStart={draggable && !selectable ? onDragStart : undefined}
      selectable={selectable}
      checked={checked}
      selected={selectable && checked}
      selectionEdge={selectionEdge ?? undefined}
      onPrimaryClick={(event) => {
        if (selectable && onSelect) {
          onSelect(event);
          return;
        }
        onOpen();
      }}
      tooltip={task.notes.trim() || task.title}
      menuItems={
        selectable
          ? undefined
          : menuGroups(
              [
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
              ],
              rescheduleGroup,
              actions?.taskMenu(task) ?? [],
              [
                {
                  label: t["menu.delete"],
                  icon: <Trash2 size={14} />,
                  danger: true,
                  onClick: onDelete,
                },
              ],
            )
      }
      leading={
        selectable ? undefined : (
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
            <span
              className={`relative flex size-[18px] items-center justify-center rounded-chip border transition-colors ${
                toggling
                  ? "border-accent bg-accent/10 text-[var(--accent-text)]"
                  : completed
                    ? "border-accent/50 bg-accent/10 text-[var(--accent-text)]"
                    : "border-strong text-transparent group-hover/check:border-accent group-hover/check:text-[var(--accent-text)]"
              }`}
            >
              {toggling && !completed && (
                <span className="motion-ripple pointer-events-none absolute inset-[-4px] rounded-full border border-[var(--accent)]" />
              )}
              {toggling && !completing ? (
                <Spinner size={12} className="motion-reduce:animate-none" />
              ) : (
                <Check size={12} strokeWidth={2.5} />
              )}
            </span>
          </button>
        )
      }
      title={
        wide ? (
          <span className="flex min-w-0 items-baseline gap-2">
            <span
              className={
                completed || completing
                  ? "min-w-0 shrink truncate text-muted line-through"
                  : "min-w-0 shrink truncate font-medium text-primary"
              }
            >
              {task.title}
            </span>
            {notePreview && <span className="min-w-0 shrink truncate text-caption text-tertiary">{notePreview}</span>}
          </span>
        ) : (
          <span className="flex min-w-0 flex-col gap-1">
            <span
              className={
                completed || completing
                  ? "truncate text-muted line-through"
                  : "line-clamp-2 whitespace-normal break-words text-primary"
              }
            >
              {task.title}
            </span>
            {(capability || challenge || dateText) && (
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                {dateText && (
                  <span
                    className={`whitespace-normal text-caption tabular-nums ${
                      overdue ? "text-attention" : "text-tertiary"
                    }`}
                  >
                    {dateText}
                  </span>
                )}
                {capability && (
                  <Badge palette={badgePalette} className="max-w-full">
                    <span className="truncate">{capability.name}</span>
                  </Badge>
                )}
                {challenge && (
                  <span className="inline-flex min-w-0 max-w-full items-center gap-1 text-meta text-muted">
                    <Flag size={10} className="shrink-0" />
                    <span className="truncate">{challenge.title}</span>
                  </span>
                )}
              </span>
            )}
          </span>
        )
      }
      meta={
        wide && (capability || challenge || dateText) ? (
          <span className="flex min-w-0 max-w-[55%] items-center gap-2 pl-2">
            {challenge && (
              <Badge variant="outline" className="min-w-0 max-w-[140px]">
                <Flag size={10} className="mr-1 inline-block shrink-0 opacity-70" />
                <span className="truncate">{challenge.title}</span>
              </Badge>
            )}
            {capability && (
              <Badge palette={badgePalette} className="min-w-0 max-w-[120px]">
                <span className="truncate">{capability.name}</span>
              </Badge>
            )}
            {dateText && (
              <span
                className={`min-w-[64px] truncate text-right text-caption tabular-nums ${
                  overdue ? "font-medium text-attention" : "text-tertiary"
                }`}
              >
                {dateText}
              </span>
            )}
          </span>
        ) : undefined
      }
    />
  );
}
