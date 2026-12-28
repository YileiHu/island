import { useRef, useState } from "react";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import Collapse from "../Collapse";
import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import IslandHorizon from "../IslandHorizon";
import { useFlip } from "../../lib/useFlip";
import { localDateFromStamp } from "../../lib/dates";
import { useT } from "../../i18n";
import type { GrowthTask } from "../../shared/models";
import type { TaskViewProps } from "./types";
import GrowthTaskQuickAdd from "./GrowthTaskQuickAdd";
import GrowthTaskRow from "./GrowthTaskRow";
import { taskContentScroll } from "./taskDrawerLayout";
import { useGrowthTaskActions } from "./useGrowthTaskActions";
import styles from "./GrowthTaskDrawer.module.css";
import { SailingVignette, TaskCount } from "./TodayInk";

/** The desk shows only work that needs attention now and today's completion history. */
export default function GrowthTasksCard({
  today, tasks, buckets, capabilityColors, onOpenTask, onDeleteTask, onTaskToggled,
  onRescheduleTask, onChanged, onUpcoming,
}: TaskViewProps & { onUpcoming: () => void }) {
  const { t } = useT();
  const [completedOpen, setCompletedOpen] = useState(false);
  const [overdueOpen, setOverdueOpen] = useState(true);
  const { togglingIds, toggle } = useGrowthTaskActions(onChanged, onTaskToggled);
  const list = useRef<HTMLDivElement>(null);
  useFlip(list, { grouped: true, resetKey: Number(completedOpen) + 2 * Number(overdueOpen) });
  const completed = tasks.completed.filter(task => localDateFromStamp(task.completedAt) === today);
  const upcoming = buckets.soon.length + buckets.later.length + buckets.undated.length;

  const rows = (items: GrowthTask[]) => (
    <ul>
      {items.map(task => (
        <li key={task.id} data-flip-id={task.id} data-flip-exit="">
          <GrowthTaskRow
            task={task}
            contextDate={today}
            palette={task.capability ? capabilityColors.get(task.capability.id) : undefined}
            showCapability
            toggling={togglingIds.has(task.id)}
            onOpen={() => onOpenTask(task)}
            onToggle={() => void toggle(task)}
            onReschedule={task.completedAt ? undefined : dates => onRescheduleTask(task, dates)}
            onDelete={() => onDeleteTask(task)}
          />
        </li>
      ))}
    </ul>
  );

  const disclosure = (items: GrowthTask[], overdue: boolean) => {
    if (!items.length) return null;
    const open = overdue ? overdueOpen : completedOpen;
    const setOpen = overdue ? setOverdueOpen : setCompletedOpen;
    return (
      <section>
        <ItemRow
          aria-expanded={open}
          className={styles.groupLink}
          onPrimaryClick={() => setOpen(!open)}
          leading={<ChevronRight size={14} className={`text-muted transition-transform duration-fast ${open ? "rotate-90" : ""}`} />}
          title={
            <span className={`${styles.groupTitle} text-control font-medium ${overdue ? "text-attention" : "text-tertiary"}`}>
              {t[overdue ? "growth.tasks.group.overdue" : "growth.tasks.completedGroup.today"]}
            </span>
          }
          meta={<TaskCount count={items.length} />}
        />
        <Collapse unmountOnExit open={open} revealOverflow>{rows(items)}</Collapse>
      </section>
    );
  };

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col [container-type:inline-size]">
      <GrowthTaskQuickAdd date={today} />
      <div ref={list} className={`relative mt-3 flex-1 grid-rows-[max-content_minmax(0,1fr)] ${taskContentScroll}`}>
        <div className="flex min-w-0 flex-col gap-5">
          {buckets.today.length ? (
            <section>
              <h4 className={`${styles.groupTitle} mb-1 flex h-8 items-center px-2 text-control font-semibold text-[var(--accent-text)]`}>
                {t["growth.tasks.group.today"]}
              </h4>
              {rows(buckets.today)}
            </section>
          ) : !buckets.overdue.length && (
            <EmptyState
              size="card"
              icon={completed.length ? (
                <span aria-hidden className={`${styles.seal} text-meta font-semibold tabular-nums`}>
                  <IslandHorizon className="w-24" />
                  <span className="text-control">{t["growth.tasks.completedGroup.today"]}</span>
                  <time dateTime={today}>{today}</time>
                </span>
              ) : undefined}
              text={t[completed.length ? "growth.tasks.todayDone" : "growth.tasks.todayEmpty"]}
            />
          )}
          {disclosure(buckets.overdue, true)}
          <div className="space-y-1">
            <ItemRow
              onPrimaryClick={onUpcoming}
              className={styles.groupLink}
              leading={<ArrowUpRight size={14} className="text-[var(--accent-text)]" />}
              title={<span className={`${styles.groupTitle} text-control text-[var(--accent-text)]`}>{t["growth.tasks.upcoming"]}</span>}
              meta={<TaskCount count={upcoming} />}
            />
            {disclosure(completed, false)}
          </div>
        </div>
        <SailingVignette />
      </div>
    </section>
  );
}
