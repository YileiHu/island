import type { PaletteColor } from "../../lib/colors";
import type { GrowthTaskBuckets } from "../../lib/taskDates";
import type { GrowthTask, GrowthTasksPayload } from "../../shared/models";

export interface TaskViewProps {
  today: string;
  tasks: GrowthTasksPayload;
  buckets: GrowthTaskBuckets;
  capabilityColors: Map<number, PaletteColor>;
  onOpenTask: (task: GrowthTask) => void;
  onDeleteTask: (task: GrowthTask) => void;
  onTaskToggled: (task: GrowthTask, action: "completed" | "reopened") => void;
  onRescheduleTask: (task: GrowthTask, dates: Pick<GrowthTask, "scheduledDate" | "dueDate">, message?: string) => void;
  onChanged: () => void;
}

/** Prefill for a new work, e.g. opened from a challenge or a capability. */
export interface GrowthArtifactDefaults {
  capabilityId?: number | null;
  challengeId?: number | null;
  /** Local calendar date (YYYY-MM-DD); clamped to the season on the board. */
  createdOn?: string;
}

/** Prefill for a new task, e.g. opened from a challenge, capability, or calendar day. */
export interface GrowthTaskDefaults {
  title?: string;
  /** Clear the originating quick entry only after a successful create. */
  onCreated?: () => void;
  capabilityId?: number | null;
  challengeId?: number | null;
  /** Local calendar date (YYYY-MM-DD); empty string creates an undated task. */
  date?: string;
}

