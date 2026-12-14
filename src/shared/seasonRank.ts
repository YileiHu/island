import type { GrowthSeasonRank, GrowthSeasonRankTier } from "./models";

export const SEASON_RANKS = [
  { key: "bronze", minimum: 0 },
  { key: "silver", minimum: 100 },
  { key: "gold", minimum: 200 },
  { key: "emerald", minimum: 300 },
  { key: "diamond", minimum: 400 },
  { key: "rainbow", minimum: 500 },
  { key: "radium", minimum: 600 },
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
  /** Stars earned; the last rank itself already counts as the first one. */
  star: number;
  /** Points earned inside the current star (0 .. PRESTIGE_STAR_STEP). */
  into: number;
  /** Points still needed for the next star. */
  remaining: number;
}

/**
 * Past the final rank the score keeps climbing inside that rank: every
 * PRESTIGE_STAR_STEP points adds a star, so the progress bar never ends up full
 * and frozen. Below the final rank there is no prestige (star 0) — the ordinary
 * 0..max track still has room.
 */
export function seasonPrestige(points: number): SeasonPrestige {
  const ceiling = SEASON_RANKS[SEASON_RANKS.length - 1].minimum;
  if (points < ceiling) return { star: 0, into: 0, remaining: 0 };
  const into = (points - ceiling) % PRESTIGE_STAR_STEP;
  return {
    star: Math.floor((points - ceiling) / PRESTIGE_STAR_STEP) + 1,
    into,
    remaining: PRESTIGE_STAR_STEP - into,
  };
}
