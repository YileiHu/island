import type { GrowthSeasonRank, GrowthSeasonRankTier } from "./models";

export const SEASON_RANKS = [
  { key: "bronze", minimum: 0 },
  { key: "silver", minimum: 100 },
  { key: "gold", minimum: 200 },
  { key: "emerald", minimum: 300 },
  { key: "diamond", minimum: 400 },
  { key: "radium", minimum: 500 },
  { key: "genesis", minimum: 600 },
] as const;

export const SEASON_POINTS = { review: 10, diary: 5, task: 1 };
export const SEASON_DIARY_MIN_CHARS = 200;

/**
 * Points a passed challenge banks, indexed by difficulty 1..6 (C/B/A/S/SS/SSS).
 * Each step is worth more because difficulty weighs the ability gap, the
 * workload and how much the result matters.
 */
export const CHALLENGE_POINTS = [25, 40, 50, 75, 100, 150] as const;

/** Points a passed challenge banks, decided by its difficulty alone. */
export function challengeSeasonPoints(difficultyLevel: number): number {
  const index = Math.min(
    CHALLENGE_POINTS.length,
    Math.max(1, Math.round(difficultyLevel)),
  ) - 1;
  return CHALLENGE_POINTS[index];
}

export function seasonRankTotal(rank: GrowthSeasonRank): number {
  return rank.challengePoints + rank.reviewPoints + rank.diaryPoints + rank.taskPoints;
}

export function seasonRankIndex(points: number): number {
  const next = SEASON_RANKS.findIndex(({ minimum }) => minimum > points);
  return next === -1 ? SEASON_RANKS.length - 1 : next - 1;
}

export function seasonRankKey(points: number): GrowthSeasonRankTier {
  return SEASON_RANKS[seasonRankIndex(points)].key;
}

/** Settled seasons freeze their tier; running ones derive it from the score. */
export function seasonRankDisplayIndex(rank: GrowthSeasonRank | null, points: number): number {
  const saved = SEASON_RANKS.findIndex(({ key }) => key === rank?.finalTier);
  return saved === -1 ? seasonRankIndex(points) : saved;
}

/** Points per star once the last rank is reached. */
export const PRESTIGE_STAR_STEP = 100;

export interface SeasonPrestige {
  /** Genesis starts at zero stars. */
  star: number;
  /** Points still needed for the next star. */
  remaining: number;
}

/** The first star caps the rail. Later stars only advance the next target. */
export function seasonPrestige(points: number): SeasonPrestige {
  const ceiling = SEASON_RANKS[SEASON_RANKS.length - 1].minimum;
  if (points < ceiling) return { star: 0, remaining: 0 };
  const extra = points - ceiling;
  return {
    star: Math.floor(extra / PRESTIGE_STAR_STEP),
    remaining: PRESTIGE_STAR_STEP - (extra % PRESTIGE_STAR_STEP),
  };
}
