import { memo, type RefObject } from "react";
import { CheckCircle2, ChevronRight } from "lucide-react";
import Collapse from "../Collapse";
import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import IslandHorizon from "../IslandHorizon";
import { useFlip } from "../../lib/useFlip";
import { selectionEdgeAt } from "../../lib/selectionEdge";
import type { MultiSelect } from "../../lib/useMultiSelect";
import { useT } from "../../i18n";
import type { GrowthTask } from "../../shared/models";
import type { TaskViewProps } from "./types";
import { startTaskDrag, type TaskDrag } from "./GrowthTaskCalendarView";
import GrowthTaskRow from "./GrowthTaskRow";
import { taskContentScroll } from "./taskDrawerLayout";
import { useGrowthTaskActions } from "./useGrowthTaskActions";
import styles from "./GrowthTaskDrawer.module.css";
import { SailingVignette, TaskCount } from "./TodayInk";

export type Disclosure = "overdue" | "done" | "undated";

export interface TaskSection {
  key: string;
  label: string;
  accent?: "overdue" | "today" | "neutral";
  items: GrowthTask[];
  disclosure?: Disclosure;
  contextDate?: string;
}

export type TaskEmptyKey = "filterEmpty" | "calendar.unscheduledEmpty" | "calendar.dayEmpty" | "todayDone" | "todayEmpty" | "allDone" | "cardEmpty";

interface Props extends Pick<TaskViewProps, "today" | "capabilityColors" | "onOpenTask" | "onDeleteTask" |
  "onTaskToggled" | "onRescheduleTask" | "onChanged"> {
  listRef: RefObject<HTMLDivElement | null>;
  sections: TaskSection[];
  open: Record<Disclosure, boolean>;
  onDisclosure: (key: Disclosure) => void;
  scopeKey: string;
  emptyKey?: TaskEmptyKey;
  stacked: boolean;
  selectable: boolean;
  selected: MultiSelect<number>["selected"];
  onSelect: MultiSelect<number>["toggle"];
  onDrag?: (drag: TaskDrag) => void;
}

// Let Collapse skip building the whole pool when the disclosure is closed.
function TaskRows({ section, actions, card }: {
  section: TaskSection;
  actions: ReturnType<typeof useGrowthTaskActions>;
  card: Props;
}) {
  const { capabilityColors, onSelect, selected, onDrag, onOpenTask, onDeleteTask, onRescheduleTask } = card;
  const selectable = card.selectable && section.disclosure !== "done";
  const keys = selectable ? section.items.map(task => task.id) : [];
  return (
    <ul>
      {section.items.map((task, index) => {
        const completed = task.completedAt !== null;
        // Only the drag source changes when switching between the two
        // overviews. Leave the memoized row and its menu intact.
        const draggable = !!onDrag && !completed && !selectable;
        return (
          <li
            key={task.id}
            data-flip-id={task.id}
            data-flip-exit=""
            draggable={draggable}
            onDragStart={draggable ? event => onDrag(startTaskDrag(event, task)) : undefined}
          >
            <GrowthTaskRow
              task={task}
              today={card.today}
              contextDate={section.contextDate}
              palette={task.capability ? capabilityColors.get(task.capability.id) : undefined}
              wide
              showCapability
              showChallenge
              toggling={actions.togglingIds.has(task.id)}
              selectable={selectable}
              checked={selected.has(task.id)}
              selectionEdge={selectable ? selectionEdgeAt(keys, index, selected) : null}
              onSelect={onSelect}
              onOpen={onOpenTask}
              onToggle={actions.toggle}
              onReschedule={completed ? undefined : onRescheduleTask}
              onDelete={onDeleteTask}
            />
          </li>
        );
      })}
    </ul>
  );
}

/** One scrollport across all drawer widths. Opening the drawer does not require new row measurements. */
export default memo(function GrowthTasksCard(props: Props) {
  const { t } = useT();
  const { listRef, sections, scopeKey, today, open, onDisclosure, emptyKey, stacked } = props;
  const actions = useGrowthTaskActions(props.onChanged, props.onTaskToggled);
  // In a narrow calendar the whole sheet scrolls. In the list the rows
  // have their own gutters, so offsets from the previous root don't match.
  useFlip(listRef, { grouped: true, resetKey: `${stacked}|${scopeKey}` });

  return (
    <div
      ref={listRef}
      tabIndex={-1}
      className={`relative min-w-0 focus:outline-none ${stacked ? "" : `flex-1 grid-rows-[max-content_minmax(0,1fr)] ${taskContentScroll}`} ${props.selectable ? "pb-24" : ""}`}
    >
      <div className="flex min-w-0 flex-col gap-4">
        {emptyKey && (
          <EmptyState
            size="card"
            icon={emptyKey === "todayDone" ? (
              <span aria-hidden className={`${styles.seal} text-meta font-semibold tabular-nums`}>
                <IslandHorizon className="w-24" />
                <span className="text-control">{t["growth.tasks.completedGroup.today"]}</span>
                <time dateTime={today}>{today}</time>
              </span>
            ) : emptyKey === "allDone" ? <CheckCircle2 size={24} className="text-[var(--accent-text)]" /> : undefined}
            text={t[`growth.tasks.${emptyKey}`]}
          />
        )}
        {sections.length > 0 && (
          <div className={styles.rowWindow}>
            <div className={`${styles.groups} flex flex-col gap-4`}>
              {sections.map(section => {
                const { disclosure, accent, items, label } = section;
                const tone = accent === "overdue" ? "text-attention"
                  : accent === "today" ? "text-[var(--accent-text)]" : "text-secondary";
                const rows = <TaskRows section={section} actions={actions} card={props} />;
                return (
                  <section key={section.key} className="space-y-1">
                    {disclosure ? (
                      <>
                        <ItemRow
                          aria-expanded={open[disclosure]}
                          className={styles.groupLink}
                          onPrimaryClick={() => onDisclosure(disclosure)}
                          leading={<ChevronRight size={14} className={`text-muted transition-transform duration-fast ${open[disclosure] ? "rotate-90" : ""}`} />}
                          title={<span className={`${styles.groupTitle} text-control font-medium ${tone}`}>{label}</span>}
                          meta={<TaskCount count={items.length} />}
                        />
                        <Collapse unmountOnExit open={open[disclosure]} revealOverflow>{rows}</Collapse>
                      </>
                    ) : (
                      <>
                        <div className={`${styles.groupLink} flex h-8 items-baseline gap-2 px-2 py-1`}>
                          <h4 className={`${styles.groupTitle} min-w-0 truncate text-control font-semibold ${tone}`}>{label}</h4>
                          <TaskCount count={items.length} />
                        </div>
                        {rows}
                      </>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        )}
      </div>
      {!stacked && <SailingVignette />}
    </div>
  );
});
