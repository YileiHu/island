import { useCallback, useState } from "react";
import { useT } from "../../i18n";
import { motionDurationMs } from "../../lib/motion";
import { useToast } from "../../lib/toast";
import type { GrowthTask } from "../../shared/models";

export type GrowthTaskToggleAction = "completed" | "reopened";

/**
 * Complete/reopen for a task row, shared by the overview card, a capability's
 * related list and a challenge's task list. Pass the saved task to the owner
 * so it can reconcile the visible list while the full refresh is in flight.
 */
export function useGrowthTaskActions(
  onChanged: () => void,
  onToggled: (task: GrowthTask, action: GrowthTaskToggleAction) => void,
) {
  const { t } = useT();
  const showToast = useToast();
  const [togglingIds, setTogglingIds] = useState<Set<number>>(new Set());

  const toggle = useCallback(
    async (task: GrowthTask) => {
      if (togglingIds.has(task.id)) return;
      const reopening = task.completedAt !== null;
      setTogglingIds((current) => new Set(current).add(task.id));
      let saved: GrowthTask;
      try {
        if (reopening) {
          saved = await window.desktop.reopenGrowthTask(task.id);
        } else {
          const start = performance.now();
          saved = await window.desktop.completeGrowthTask(task.id);
          // Let the checked state register, without adding latency to slow saves or reduced motion.
          const remaining = motionDurationMs("base") - (performance.now() - start);
          if (remaining > 0) await new Promise(resolve => window.setTimeout(resolve, remaining));
        }
      } catch {
        showToast(t["common.saveFailed"], "error");
        return;
      } finally {
        setTogglingIds((current) => {
          const next = new Set(current);
          next.delete(task.id);
          return next;
        });
      }
      onChanged();
      try {
        onToggled(saved, reopening ? "reopened" : "completed");
      } catch {
        // The task was saved. Presentation failures must not prompt a retry.
      }
    },
    [onToggled, onChanged, showToast, t, togglingIds],
  );

  return { togglingIds, toggle };
}
