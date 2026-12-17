import type { Translation } from "../../i18n/zh";
import { LEVEL_GRADES } from "../../lib/growth";
import type {
  GrowthArtifactKind,
  GrowthChallengeStatus,
  GrowthEvidenceKind,
} from "../../shared/models";

// Key tables keep the level copy addressable without string concatenation, so
// a missing translation is a type error.
export const LEVEL_NAME_KEYS = [
  "growth.levelName.1",
  "growth.levelName.2",
  "growth.levelName.3",
  "growth.levelName.4",
  "growth.levelName.5",
  "growth.levelName.6",
] as const satisfies readonly (keyof Translation)[];

export const LEVEL_HINT_KEYS = [
  "growth.levelHint.1",
  "growth.levelHint.2",
  "growth.levelHint.3",
  "growth.levelHint.4",
  "growth.levelHint.5",
  "growth.levelHint.6",
] as const satisfies readonly (keyof Translation)[];

/**
 * Challenge difficulty reads the same C..SSS scale as capability levels but
 * describes the task instead of the person: "how demanding is this" rather
 * than "what can someone at this level do". Keep the two sets separate.
 */
export const CHALLENGE_LEVEL_HINT_KEYS = [
  "growth.challengeLevelHint.1",
  "growth.challengeLevelHint.2",
  "growth.challengeLevelHint.3",
  "growth.challengeLevelHint.4",
  "growth.challengeLevelHint.5",
  "growth.challengeLevelHint.6",
] as const satisfies readonly (keyof Translation)[];

export const EVIDENCE_KIND_KEYS: Record<GrowthEvidenceKind, keyof Translation> = {
  artifact: "growth.evidenceKind.artifact",
  feedback: "growth.evidenceKind.feedback",
  metric: "growth.evidenceKind.metric",
  usage: "growth.evidenceKind.usage",
};

export const EVIDENCE_KINDS: GrowthEvidenceKind[] = ["artifact", "feedback", "metric", "usage"];

/** Level picker options (1..6, labelled C/B/A/S/SS/SSS). */
export const LEVEL_VALUE_OPTIONS = LEVEL_GRADES.map((grade, index) => ({
  value: String(index + 1),
  label: grade,
}));

export const ARTIFACT_KIND_KEYS: Record<GrowthArtifactKind, keyof Translation> = {
  demo: "growth.artifactKind.demo",
  doc: "growth.artifactKind.doc",
  software: "growth.artifactKind.software",
  release: "growth.artifactKind.release",
  other: "growth.artifactKind.other",
};

export const CHALLENGE_STATUS_KEYS: Record<GrowthChallengeStatus, keyof Translation> = {
  open: "growth.challengeStatus.open",
  passed: "growth.challengeStatus.passed",
  failed: "growth.challengeStatus.failed",
  abandoned: "growth.challengeStatus.abandoned",
  expired: "growth.challengeStatus.expired",
};
