import { useCallback, useState } from "react";
import { useT } from "../../i18n";
import { motionDurationMs } from "../../lib/motion";
import { useToast } from "../../lib/toast";
import type { GrowthTask } from "../../shared/models";

export type GrowthTaskToggleAction = "completed" | "reopened";

/**
 * Complete/reopen for a task row, shared by the overview card, a capability's
 * related list and a challenge's task list. When `onToggled` is provided the
 * caller owns the success toast (it can offer "settle the forecast" instead of
 * undo).
 */
export function useGrowthTaskActions(
  onChanged: () => void,
  onToggled: (task: GrowthTask, action: GrowthTaskToggleAction) => void,
) {
  const { t } = useT();
  const showToast = useToast();
  const [togglingIds, setTogglingIds] = useState<Set<number>>(new Set());

  const refresh = useCallback(() => {
    onChanged();
  }, [onChanged]);

  const toggle = useCallback(
    async (task: GrowthTask) => {
      if (togglingIds.has(task.id)) return;
      const reopening = task.completedAt !== null;
      setTogglingIds((current) => new Set(current).add(task.id));
      let saved = false;
      try {
        if (reopening) {
          await window.desktop.reopenGrowthTask(task.id);
        } else {
          const start = performance.now();
          await window.desktop.completeGrowthTask(task.id);
          // Let the checked state register, without adding latency to slow saves or reduced motion.
          const remaining = motionDurationMs("base") - (performance.now() - start);
          if (remaining > 0) await new Promise(resolve => window.setTimeout(resolve, remaining));
        }
        saved = true;
        refresh();
      } catch {
        showToast(t["common.saveFailed"], "error");
      } finally {
        setTogglingIds((current) => {
          const next = new Set(current);
          next.delete(task.id);
          return next;
        });
      }
      if (!saved) return;
      // The toast is presentation only: a failure there must not read as a
      // failed save (the row is already persisted).
      try {
        onToggled(task, reopening ? "reopened" : "completed");
      } catch {
        /* the caller's toast is best-effort */
      }
    },
    [onToggled, refresh, showToast, t, togglingIds],
  );

  return { togglingIds, toggle };
}
