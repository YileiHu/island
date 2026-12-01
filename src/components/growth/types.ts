export type GrowthViewKey = "today" | "diary" | "capabilities" | "challenges" | "chronicle";

/** Read-only "related diary" list for a date range (season or year). */
export interface GrowthDiaryFilter {
  from: string;
  to: string;
  label: string;
}

/** Prefill for a new work, e.g. opened from a challenge or a capability. */
export interface GrowthArtifactDefaults {
  capabilityId?: number | null;
  challengeId?: number | null;
  /** Local calendar date (YYYY-MM-DD); clamped to the season on the board. */
  createdOn?: string;
}

/** Prefill for a new task, e.g. opened from a challenge or a capability. */
export interface GrowthTaskDefaults {
  capabilityId?: number | null;
  challengeId?: number | null;
}

