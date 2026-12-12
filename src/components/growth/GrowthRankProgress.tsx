import { Sparkle } from "lucide-react";
import { useT } from "../../i18n";
import { seasonRankColor } from "../../lib/colors";
import { SEASON_RANKS, seasonPrestige, seasonRankIndex } from "../../shared/seasonRank";
import { useElementSize } from "../useElementSize";
import GrowthDisplayTitle from "./GrowthDisplayTitle";

const maxPoints = SEASON_RANKS[SEASON_RANKS.length - 1].minimum;

/**
 * Height (18–100% of the lane) sampled at a normalized position, so the
 * envelope stays stable when the responsive bar count changes on resize.
 */
function waveHeight(u: number): number {
  const slot = u * 96;
  const smooth = 0.5 + 0.5 * Math.sin(slot * 0.55 + 1.2);
  const jitter = Math.abs(Math.sin((slot + 1) * 12.9898) * 43758.5453) % 1;
  return 18 + 82 * (smooth * 0.35 + jitter * 0.65);
}

/**
 * Thin fixed-width cells: the count grows with the lane, never the width.
 * Pitch 6px keeps the gap near 2px until the 180-bar cap, after which extra
 * width goes into the gaps.
 */
const BAR_WIDTH = 4;
const MIN_BARS = 24;
const MAX_BARS = 180;
const TARGET_PITCH = 6;

/** "Distance to the next tier" line, shared by the hero and the summary cards. */
export function GrowthRankStatus({ points }: { points: number }) {
  const { t } = useT();
  const next = SEASON_RANKS[seasonRankIndex(points) + 1];
  if (next) {
    return t["growth.rank.next"]
      .replace("{rank}", t[`growth.rank.${next.key}`])
      .replace("{points}", String(next.minimum - points));
  }
  // Past the last rank the goal becomes the next prestige star, so the line
  // keeps naming a concrete target instead of saying "you are done".
  const prestige = seasonPrestige(points);
  return t["growth.rank.prestigeNext"]
    .replace("{star}", String(prestige.star + 1))
    .replace("{points}", String(prestige.remaining));
}

export default function GrowthRankProgress({
  points,
  current,
  compact = false,
  showScore = false,
  lane,
}: {
  points: number;
  current: number;
  compact?: boolean;
  /** Floating score above the track's current position (hero only). */
  showScore?: boolean;
  /**
   * Smaller scale for the track: the prestige star after the last rank. The
   * wave then keeps moving instead of sitting full for the rest of the season.
   * `marks` are the star numbers at the two ends (current / next).
   */
  lane?: { value: number; max: number; marks?: [number, number] };
}) {
  const { t } = useT();
  const [trackRef, { width }] = useElementSize<HTMLSpanElement>();
  const staggerLabels = width > 0 && width < 360;
  const scaleMax = lane?.max ?? maxPoints;
  const reached = Math.min(scaleMax, lane?.value ?? points);
  const position = (reached / scaleMax) * 100;
  const activeRatio = reached / scaleMax;
  const barCount =
    width > 0
      ? Math.min(MAX_BARS, Math.max(MIN_BARS, Math.round(width / TARGET_PITCH)))
      : compact
        ? 32
        : 64;
  const rankColor = seasonRankColor(current);
  const color = rankColor.bar;
  const activeCount = Math.floor(activeRatio * barCount);
  const gap = barCount > 1 ? (width - barCount * BAR_WIDTH) / (barCount - 1) : 0;
  /**
   * Snap the marker to the centre of the frontmost reached cell, so it never
   * straddles a bar or lets one bleed past the current position.
   */
  const markerPct =
    width > 0
      ? activeCount > 0
        ? (((activeCount - 1) * (BAR_WIDTH + gap) + BAR_WIDTH / 2) / width) * 100
        : 0
      : position;
  // The marker is centred on its cell, so at 0% it would hang half outside the
  // track; the compact summary sits in a truncating title slot that clips that
  // overflow. Clamp both ends to keep the full bar visible at 0 and 100%.
  const markerHalfPct = width > 0 ? (BAR_WIDTH / 2 / width) * 100 : 0;
  const markerLeftPct = Math.min(100 - markerHalfPct, Math.max(markerHalfPct, markerPct));
  const scoreAlign =
    activeCount === 0 ? "" : activeCount >= barCount ? "-translate-x-full" : "-translate-x-1/2";
  return (
    <span className="block">
      {showScore && (
        <span className="relative mb-1 block h-7">
          <span
            className={`absolute bottom-0 whitespace-nowrap ${scoreAlign}`}
            style={{ left: `${markerPct}%` }}
          >
            <GrowthDisplayTitle as="span" tier="s" glowColor={rankColor.glow} className="text-primary">
              {points}
            </GrowthDisplayTitle>
          </span>
        </span>
      )}
      <span
        ref={trackRef}
        className={`relative flex items-center justify-between ${compact ? "h-5" : "h-9"}`}
        role="progressbar"
        aria-label={t["growth.rank.progress"]}
        aria-valuemin={0}
        aria-valuemax={scaleMax}
        aria-valuenow={reached}
        aria-valuetext={
          lane
            ? `${reached} / ${scaleMax}`
            : t["growth.rank.points"].replace("{points}", String(points))
        }
      >
        {Array.from({ length: barCount }, (_, index) => {
          const active = index < activeCount;
          return (
            <span
              key={index}
              className={`shrink-0 rounded-full transition-colors duration-300 ${
                active ? "growth-wave-pulse" : ""
              }`}
              style={{
                width: BAR_WIDTH,
                height: `${waveHeight((index + 0.5) / barCount)}%`,
                backgroundColor: active ? color : "transparent",
                boxShadow: active
                  ? `0 0 ${compact ? 4 : 6}px color-mix(in srgb, ${color} 55%, transparent)`
                  : undefined,
                animationDelay: active ? `${(-((index * 0.137) % 1.4)).toFixed(2)}s` : undefined,
                animationDuration: active
                  ? `${(1.08 + (index % 6) * 0.09).toFixed(2)}s`
                  : undefined,
              }}
            />
          );
        })}
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 h-[2px] -translate-y-1/2 rounded-full"
          style={{
            left: `${markerLeftPct}%`,
            right: 0,
            backgroundColor: "rgb(var(--c-tint) / 0.24)",
          }}
        />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 -translate-x-1/2 rounded-full"
          style={{
            width: BAR_WIDTH,
            left: `${markerLeftPct}%`,
            background: `color-mix(in srgb, ${color} 40%, white)`,
            boxShadow: `0 0 4px 1px ${color}, 0 0 12px 3px color-mix(in srgb, ${color} 65%, transparent)`,
          }}
        />
      </span>
      {!compact && lane && (
        <span className="relative mt-2 flex h-9 items-start justify-between text-meta tabular-nums">
          <span className="flex flex-col items-start gap-0.5">
            <span className="flex items-center gap-1 font-semibold text-primary">
              <Sparkle size={11} strokeWidth={1.5} fill="currentColor" />
              {lane.marks?.[0]}
            </span>
            <span>0</span>
          </span>
          <span className="flex flex-col items-end gap-0.5">
            <span className="flex items-center gap-1 text-muted">
              <Sparkle size={11} strokeWidth={1.5} fill="none" />
              {lane.marks?.[1]}
            </span>
            <span>{scaleMax}</span>
          </span>
        </span>
      )}
      {!compact && !lane && (
        <span className={`relative mt-2 block text-meta tabular-nums ${staggerLabels ? "h-[4.5rem]" : "h-9"}`}>
          {SEASON_RANKS.map(({ key, minimum }, index) => (
            <span
              key={key}
              className={`absolute flex flex-col whitespace-nowrap ${
                index === 0
                  ? "items-start"
                  : index === SEASON_RANKS.length - 1
                    ? "-translate-x-full items-end"
                    : "-translate-x-1/2 items-center"
              } ${index === current ? "font-semibold text-primary" : "text-muted"}`}
              style={{
                left: `${(minimum / maxPoints) * 100}%`,
                top: staggerLabels && index % 2 === 1 ? "50%" : 0,
              }}
            >
              <span>{t[`growth.rank.${key}`]}</span>
              <span>{minimum}</span>
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
