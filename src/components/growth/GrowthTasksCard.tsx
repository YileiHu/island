import Collapse from "../Collapse";
import { type queryToday } from "../../lib/objectViews";
import { useGrowth } from "./GrowthProvider";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronRight, Trash2 } from "lucide-react";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import EmptyState from "../EmptyState";
import Input from "../Input";
import ItemRow from "../ItemRow";
import { useFlip } from "../../lib/useFlip";
import GrowthSectionHeading from "./GrowthSectionHeading";
import { seasonTitleStyle } from "../../lib/displayTitle";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { type GrowthTaskBuckets } from "../../lib/taskDates";
import type { PaletteColor } from "../../lib/colors";
import type { GrowthTask } from "../../shared/models";
import GrowthTaskRow from "./GrowthTaskRow";
import { useGrowthTaskActions } from "./useGrowthTaskActions";

interface Props {
  result: ReturnType<typeof queryToday>;
  /** Domain colour per linked capability, so task badges match the capability page. */
  capabilityColors: Map<number, PaletteColor>;
  onOpenTask: (task: GrowthTask) => void;
  onDeleteTask: (task: GrowthTask) => void;
  onTaskToggled: (task: GrowthTask, action: "completed" | "reopened") => void;
  onChanged: () => void;
}

const GROUP_KEYS = ["overdue", "today", "soon", "later", "undated"] as const;

// Typing here must not measure the entire task list on every keystroke.
function QuickAddTask({ today, onChanged }: { today: Props["result"]["today"]; onChanged: Props["onChanged"] }) {
  const { t } = useT();
  const showToast = useToast();
  const { quickCapture, setQuickCapture } = useGrowth();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!quickCapture) return;
    input.current?.focus();
    setQuickCapture(false);
  }, [quickCapture, setQuickCapture]);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  const add = async () => {
    const clean = title.trim();
    if (!clean || busy) return;
    setBusy(true);
    try {
      await window.desktop.addGrowthTask({
        title: clean,
        scheduledDate: today,
        dueDate: today,
      });
      setTitle(current => current === title ? "" : current);
      onChanged();
    } catch {
      showToast(t["common.saveFailed"], "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Input ref={input}
      className="w-full min-w-0"
      value={title}
      aria-busy={busy}
      aria-label={t["growth.tasks.quickAdd"]}
      placeholder={t["growth.tasks.quickAdd"]}
      onChange={(event) => setTitle(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          void add();
        }
      }}
    />
  );
}

/**
 * The task list on Today. One quick-add input is the only creation point; dates and
 * capabilities are edited in the task modal.
 * Every row is the shared `GrowthTaskRow`, so complete/reopen/edit/delete behave
 * the same here and in a capability's related list.
 */
export default function GrowthTasksCard({
  result,
  capabilityColors,
  onOpenTask,
  onDeleteTask,
  onTaskToggled,
  onChanged,
}: Props) {
  const { t } = useT();
  const showToast = useToast();
  const [completedOpen, setCompletedOpen] = useState(false);
  const [clearingCompleted, setClearingCompleted] = useState(false);
  const { togglingIds, toggle } = useGrowthTaskActions(onChanged, onTaskToggled);

  const { tasks, today, buckets } = result;
  const list = useRef<HTMLDivElement>(null);
  useFlip(list, { grouped: true, resetKey: completedOpen });

  const clearCompleted = async () => {
    try {
      const removed = await window.desktop.clearCompletedGrowthTasks();
      setCompletedOpen(false);
      onChanged();
      if (removed > 0) {
        showToast(t["growth.tasks.clearedToast"].replace("{count}", String(removed)), "success");
      }
    } catch {
      showToast(t["common.deleteFailed"], "error");
      throw new Error("clear failed");
    }
  };

  const taskRow = (task: GrowthTask, completed = false) => (
    <li key={task.id} data-flip-id={task.id} data-flip-exit="">
      <GrowthTaskRow
        task={task}
        palette={task.capability ? capabilityColors.get(task.capability.id) : undefined}
        showCapability
        showCompletedDate={completed}
        toggling={togglingIds.has(task.id)}
        onOpen={() => onOpenTask(task)}
        onToggle={() => void toggle(task)}
        onDelete={() => onDeleteTask(task)}
      />
    </li>
  );

  const group = (key: (typeof GROUP_KEYS)[number], items: GrowthTask[]) => {
    if (items.length === 0) return null;
    return (
      <section key={key} className="space-y-1">
        <div className="flex items-center gap-2 px-2">
          <span style={seasonTitleStyle} className={`text-control font-semibold ${key === "overdue" ? "text-danger" : key === "today" ? "text-[var(--accent-text)]" : "text-secondary"}`}>
            {t[`growth.tasks.group.${key}`]}
          </span>
          <span className="tabular-nums text-caption text-tertiary">{items.length}</span>
        </div>
        <ul>{items.map((task) => taskRow(task))}</ul>
      </section>
    );
  };

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      <GrowthSectionHeading title={t["growth.tasks.pending"]} count={tasks.open.length} />
      <QuickAddTask today={today} onChanged={onChanged} />

      <div ref={list} className="relative mt-5 min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
        {tasks.open.length === 0 ? (
          <EmptyState
            size="card"
            icon={tasks.completed.length ? <CheckCircle2 size={22} className="text-success" /> : undefined}
            text={tasks.completed.length ? t["growth.tasks.allDone"] : t["growth.tasks.cardEmpty"]}
          />
        ) : (
          GROUP_KEYS.map((key) => group(key, buckets[key as keyof GrowthTaskBuckets]))
        )}

        {/* A section-level rule separates open from completed; rows inside a
            list stay divider-free. No rule when there is nothing above it. */}
        {tasks.completed.length > 0 && (
          <section
            className={`space-y-1 ${
              tasks.open.length > 0 ? "border-t border-line/40 pt-2" : "pt-1"
            }`}
          >
            <div className="flex items-center gap-1">
              <div className="min-w-0 flex-1">
                <ItemRow
                  onPrimaryClick={() => setCompletedOpen((open) => !open)}
                  leading={
                    <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center text-muted">
                      <ChevronRight size={14} className={`transition-transform ${completedOpen ? "rotate-90" : ""}`} />
                    </span>
                  }
                  title={<span className="text-control font-semibold text-muted" style={seasonTitleStyle}>{t["growth.tasks.completed"]}</span>}
                  meta={
                    <span className="text-caption tabular-nums text-faint">
                      {tasks.completed.length}
                    </span>
                  }
                />
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                title={t["growth.tasks.clearCompleted"]}
                aria-label={t["growth.tasks.clearCompleted"]}
                onClick={() => setClearingCompleted(true)}
              >
                <Trash2 size={14} />
              </Button>
            </div>
            <Collapse unmountOnExit open={completedOpen} revealOverflow>
              <ul>{tasks.completed.map((task) => taskRow(task, true))}</ul>
            </Collapse>
          </section>
        )}
      </div>

      <ConfirmDialog
        open={clearingCompleted}
        message={t["growth.tasks.clearCompletedConfirm"].replace(
          "{count}",
          String(tasks.completed.length),
        )}
        confirmLabel={t["growth.tasks.clearCompleted"]}
        onConfirm={clearCompleted}
        onClose={() => setClearingCompleted(false)}
      />
    </section>
  );
}
