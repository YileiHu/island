import type {
  GrowthArtifact,
  GrowthCapability,
  GrowthChallenge,
  GrowthDomain,
  GrowthSeason,
  GrowthSnapshot,
} from "../shared/models";
import { dateKey, parseSqliteTime } from "./dates";
import { tagColor, type PaletteColor, type TagColorKey } from "./colors";

// Derived values for the 养成 module. Everything here is a pure function of
// stored rows plus "now": evidence freshness is computed on read, never
// written back, so snapshots keep the judgement made at the time.

/** Task badges borrow the linked capability's domain colour. */
export function capabilityPalette(
  domains: GrowthDomain[],
  capabilities: GrowthCapability[],
): Map<number, PaletteColor> {
  const domainColors = new Map(
    domains.map((domain) => [domain.id, tagColor(domain.theme as TagColorKey)]),
  );
  const colors = new Map<number, PaletteColor>();
  for (const capability of capabilities) {
    const color = domainColors.get(capability.domainId);
    if (color) colors.set(capability.id, color);
  }
  return colors;
}

/** Level centres on a 0–100 scale so domains can be aggregated into one chart. */
export const LEVEL_BASE = [10, 26, 42, 58, 74, 90] as const;

/**
 * Game-style display grades for the six behaviour-anchored levels. Storage
 * stays 1..6; only the label changed, so every gate keeps working unchanged.
 */
export const LEVEL_GRADES = ["C", "B", "A", "S", "SS", "SSS"] as const;

/** 0-based clamp used by grade, score and the level bar. */
export function levelIndex(level: number): number {
  return Math.min(LEVEL_GRADES.length, Math.max(1, Math.round(level))) - 1;
}

export function levelGrade(level: number): string {
  return LEVEL_GRADES[levelIndex(level)];
}

const DAY_MS = 86_400_000;

export function levelScore(level: number): number {
  return LEVEL_BASE[levelIndex(level)];
}

/** Inverse of `levelScore`: the level whose centre is nearest to an aggregate score. */
export function scoreLevel(score: number | null): number | null {
  if (score === null || !Number.isFinite(score)) return null;
  let best = 1;
  let bestDistance = Infinity;
  LEVEL_BASE.forEach((base, index) => {
    const distance = Math.abs(base - score);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index + 1;
    }
  });
  return best;
}

export function daysSince(value: string | null, now: number): number | null {
  const ms = parseSqliteTime(value);
  if (ms === null) return null;
  return Math.max(0, (now - ms) / DAY_MS);
}

export interface GrowthDisplay {
  /** Level centre, 0–100. */
  score: number;
  /** More than 90 days without evidence (or never). */
  stale: boolean;
  /** No evidence has ever been recorded. */
  neverEvidenced: boolean;
}

export function capabilityDisplay(cap: GrowthCapability, now = Date.now()): GrowthDisplay {
  const days = daysSince(cap.lastEvidenceAt, now);
  return {
    score: levelScore(cap.level),
    stale: days === null || days > 90,
    neverEvidenced: days === null,
  };
}

export function capabilityGap(cap: GrowthCapability): number | null {
  return cap.targetLevel === null ? null : cap.targetLevel - cap.level;
}

export function isActive(cap: GrowthCapability): boolean {
  return cap.status === "active";
}

export interface DomainAggregate {
  domainId: number;
  /** Mean level centre of the evidenced members; null when none has evidence. */
  score: number | null;
  /** Active capabilities in the domain, evidenced or not. */
  count: number;
}

export interface DomainAggregateOptions {
  /** Include observe/archived members; the frozen year radar does. */
  includeInactive?: boolean;
  /** Require some evidence; the live overview does, the frozen radar does not. */
  requireEvidence?: boolean;
}

export function domainAggregates(
  domains: GrowthDomain[],
  capabilities: GrowthCapability[],
  now = Date.now(),
  options: DomainAggregateOptions = {},
): DomainAggregate[] {
  const membersSource =
    options.includeInactive === true ? capabilities : capabilities.filter(isActive);
  return domains.map((domain) => {
    const members = membersSource.filter((cap) => cap.domainId === domain.id);
    let sum = 0;
    let rated = 0;
    for (const cap of members) {
      const display = capabilityDisplay(cap, now);
      // The live overview only plots members with at least one piece of
      // evidence; a frozen year radar includes every member that existed then.
      if (options.requireEvidence !== false && display.neverEvidenced) continue;
      sum += display.score;
      rated += 1;
    }
    return {
      domainId: domain.id,
      score: rated === 0 ? null : sum / rated,
      count: members.length,
    };
  });
}

export interface DomainRadarAxis {
  id: number;
  label: string;
  score: number | null;
  count: number;
  color: string;
}

/** The capability overview's domain axes; the chronicle reuses the same shape. */
export function domainRadarAxes(
  domains: GrowthDomain[],
  capabilities: GrowthCapability[],
  now = Date.now(),
  options: DomainAggregateOptions = {},
): DomainRadarAxis[] {
  const aggregates = domainAggregates(domains, capabilities, now, options);
  return domains.map((domain) => {
    const aggregate = aggregates.find((item) => item.domainId === domain.id);
    return {
      id: domain.id,
      label: domain.name,
      score: aggregate?.score ?? null,
      count: aggregate?.count ?? 0,
      color: tagColor(domain.theme as TagColorKey).name,
    };
  });
}

/**
 * Capability levels as they stood at the end of `year`. The current (or a
 * future) year returns the live rows, so its chronicle radar matches the
 * capability overview exactly; past years take each capability's latest
 * snapshot on or before the local year end. The returned set is the capability
 * set that existed by then (levels frozen); current domains are still used and
 * snapshots of deleted capabilities are gone, same as the global curve.
 */
export function capabilitiesAtYearEnd(
  capabilities: GrowthCapability[],
  snapshots: GrowthSnapshot[],
  year: number,
  now = Date.now(),
): GrowthCapability[] {
  const currentYear = new Date(now).getFullYear();
  if (year >= currentYear) return capabilities;
  const cutoff = new Date(year, 11, 31, 23, 59, 59, 999).getTime();
  const latest = new Map<number, { time: number; level: number }>();
  for (const snapshot of snapshots) {
    const time = parseSqliteTime(snapshot.takenAt);
    if (time === null || time > cutoff) continue;
    const previous = latest.get(snapshot.capabilityId);
    if (!previous || time >= previous.time) {
      latest.set(snapshot.capabilityId, { time, level: snapshot.level });
    }
  }
  return capabilities
    .filter((capability) => latest.has(capability.id))
    .map((capability) => ({
      ...capability,
      level: latest.get(capability.id)?.level ?? capability.level,
    }));
}

/** Share of capability points sitting in "carry it with you" quadrants (P4 清档视图). */
export function portableShare(capabilities: GrowthCapability[]): number | null {
  const active = capabilities.filter(isActive);
  if (active.length === 0) return null;
  let total = 0;
  let portable = 0;
  for (const cap of active) {
    const score = levelScore(cap.level);
    total += score;
    if (cap.portability === "high" && cap.halfLife === "long") portable += score;
  }
  return total === 0 ? null : portable / total;
}

/** L3 needs one passed challenge, L4 two, L5 three. */
export function requiredChallengeCount(level: number): number {
  return level >= 3 ? level - 2 : 0;
}

export function passedChallengeCount(
  challenges: GrowthChallenge[],
  capabilityId: number,
): number {
  return challenges.filter(
    (challenge) => challenge.capabilityId === capabilityId && challenge.status === "passed",
  ).length;
}

export interface SeasonProgress {
  total: number;
  passed: number;
  open: number;
}

/**
 * Seasons oldest first. This is the order the poster ordinal counts along, so
 * every view that shows `S{n}` must go through here: the stored list arrives
 * running-season-first / newest-first, which would number the running one 1.
 */
export function seasonTimeline(seasons: GrowthSeason[]): GrowthSeason[] {
  return [...seasons].sort(
    (a, b) => a.startDate.localeCompare(b.startDate) || a.id - b.id,
  );
}

/** 1-based poster ordinal of a season among all seasons ever opened. */
export function seasonOrdinalOf(
  seasons: GrowthSeason[],
  seasonId: number | null,
): number {
  if (seasonId === null) return 0;
  const index = seasonTimeline(seasons).findIndex((season) => season.id === seasonId);
  return index < 0 ? 1 : index + 1;
}

export function seasonProgress(
  challenges: GrowthChallenge[],
  seasonId: number,
): SeasonProgress {
  const mine = challenges.filter((challenge) => challenge.seasonId === seasonId);
  return {
    total: mine.length,
    passed: mine.filter((challenge) => challenge.status === "passed").length,
    open: mine.filter((challenge) => challenge.status === "open").length,
  };
}

/** Artifacts that belong to a season: shipped for its challenges or inside its dates. */
export function seasonArtifacts(
  artifacts: GrowthArtifact[],
  challenges: GrowthChallenge[],
  season: GrowthSeason,
): GrowthArtifact[] {
  const challengeIds = new Set(
    challenges.filter((challenge) => challenge.seasonId === season.id).map((c) => c.id),
  );
  return artifacts.filter(
    (artifact) =>
      (artifact.challengeId !== null && challengeIds.has(artifact.challengeId)) ||
      (artifact.createdOn !== null &&
        artifact.createdOn >= season.startDate &&
        artifact.createdOn <= season.endDate),
  );
}

/** URL for an app-managed growth image (season cover or work cover). */
export function growthCoverUrl(name: string): string {
  return `prism-growth-cover://${encodeURIComponent(name)}`;
}

/**
 * New-work date default: keep the work inside the season currently on screen.
 * Without this, adding a work while reviewing a past season would give it
 * today's date and it would vanish from that season's wall.
 */
export function artifactDateForSeason(season: GrowthSeason | null): string {
  const today = dateKey(new Date());
  if (!season) return today;
  if (today < season.startDate) return season.startDate;
  if (today > season.endDate) return season.endDate;
  return today;
}

/**
 * Plain-text blurb for cards and list rows: strips the Markdown syntax readers
 * don't need in a two-line excerpt. Deliberately approximate — the detail view
 * always shows the real rendered body.
 */
export function plainTextExcerpt(source: string, max = 120): string {
  const text = source
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, "")
    .replace(/[*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max).trimEnd()}…`;
}

/** A challenge is "待补充" until at least one narrative field is written. */
export function challengeHasContent(challenge: GrowthChallenge): boolean {
  return [
    challenge.description,
    challenge.criteria,
    challenge.reflection,
    challenge.body,
  ].some((value) => value.trim() !== "");
}

// ---- Chronicle (P4) ----

export interface CurvePoint {
  /** Local YYYY-MM. */
  month: string;
  /** Mean level score of every capability with a snapshot by that month end. */
  score: number | null;
  count: number;
}

/**
 * Month-end "where was I" curve: for each month, take the latest snapshot per
 * capability that existed by then and average the level centres. A capability
 * only joins the average after its first snapshot, so a new one never drags
 * earlier months down.
 */
function monthEndPoints(
  snapshots: GrowthSnapshot[],
  months: Array<{ year: number; month: number }>,
): CurvePoint[] {
  return months.map(({ year, month }) => {
    const monthEndMs = new Date(year, month + 1, 1).getTime();
    const latest = new Map<number, { ms: number; level: number }>();
    for (const snapshot of snapshots) {
      const at = parseSqliteTime(snapshot.takenAt);
      if (at === null || at >= monthEndMs) continue;
      const previous = latest.get(snapshot.capabilityId);
      // The caller's order is not part of the contract: keep the newest row.
      if (!previous || at >= previous.ms) {
        latest.set(snapshot.capabilityId, { ms: at, level: snapshot.level });
      }
    }
    let total = 0;
    for (const entry of latest.values()) total += levelScore(entry.level);
    return {
      month: `${year}-${String(month + 1).padStart(2, "0")}`,
      score: latest.size === 0 ? null : total / latest.size,
      count: latest.size,
    };
  });
}

/** Trailing `months` months ending with the current one. */
export function globalCurve(
  snapshots: GrowthSnapshot[],
  months = 12,
  now = Date.now(),
): CurvePoint[] {
  const today = new Date(now);
  const starts: Array<{ year: number; month: number }> = [];
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const start = new Date(today.getFullYear(), today.getMonth() - offset, 1);
    starts.push({ year: start.getFullYear(), month: start.getMonth() });
  }
  return monthEndPoints(snapshots, starts);
}

/**
 * Calendar year curve, January to December. The current year stops at the
 * current month so future months are not back-filled with today's score.
 */
export function yearCurve(
  snapshots: GrowthSnapshot[],
  year: number,
  now = Date.now(),
): CurvePoint[] {
  const current = new Date(now);
  if (year > current.getFullYear()) return [];
  const lastMonth = current.getFullYear() === year ? current.getMonth() : 11;
  const months: Array<{ year: number; month: number }> = [];
  for (let month = 0; month <= lastMonth; month += 1) months.push({ year, month });
  return monthEndPoints(snapshots, months);
}
