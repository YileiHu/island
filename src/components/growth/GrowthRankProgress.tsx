import { Sparkle } from "lucide-react";
import { memo, useMemo } from "react";
import { useT } from "../../i18n";
import { seasonRankColor } from "../../lib/colors";
import { PRESTIGE_STAR_STEP, SEASON_RANKS, seasonPrestige, seasonRankIndex } from "../../shared/seasonRank";
import { useElementSize } from "../useElementSize";
import GrowthDisplayTitle from "./GrowthDisplayTitle";

const maxPoints = SEASON_RANKS[SEASON_RANKS.length - 1].minimum;

// Cut the rail and its moving highlight at the same thresholds. One continuous
// fill preserves the score position even when the available width changes.
function rankMask(halfGap: number) {
  const cuts = SEASON_RANKS.slice(1, -1).map(({ minimum }) => {
    const center = `${(minimum / maxPoints) * 100}%`;
    const from = `calc(${center} - ${halfGap}px)`;
    const to = `calc(${center} + ${halfGap}px)`;
    return `currentColor ${from}, transparent ${from} ${to}, currentColor ${to}`;
  });
  return `linear-gradient(to right, currentColor, ${cuts.join(", ")}, currentColor)`;
}

const fullMask = rankMask(2);
const compactMask = rankMask(1);
const highlight = "light-dark(rgb(var(--c-surface)), rgb(var(--c-tint)))";
const sheen = `linear-gradient(78deg,
  transparent 22%,
  color-mix(in srgb, ${highlight} 45%, transparent) 43%,
  ${highlight} 49%,
  transparent 55%,
  color-mix(in srgb, ${highlight} 50%, transparent) 60%,
  transparent 77%)`;

// Build a strip of irregular crystals. Adjacent cells share their slanted
// edges. Coordinates depend only on the cell index, never on the score.
function crystalPaths(width: number) {
  const paths = Array<string>(8).fill("");
  let top = 0;
  let bottom = 0;
  for (let i = 0; Math.min(top, bottom) < width; i++) {
    const nextTop = top + Math.round(26 + 10 * Math.sin(i * 2.39));
    const nextBottom = nextTop + Math.round(8 * Math.cos(i * 1.73));
    const y = 6 + Math.round(3 * Math.cos(i * 2.7));
    const left = top + (bottom - top) * y / 12;
    const right = nextTop + (nextBottom - nextTop) * y / 12;
    const center = `${Math.round(left + (right - left) * (0.5 + 0.24 * Math.sin(i * 4.1)))} ${y}`;
    const corners = [`${top} 0`, `${nextTop} 0`, `${nextBottom} 12`, `${bottom} 12`];
    // Batch faces by tone so only four opacity animations run at any width.
    const tones = [4 + i % 4, i % 3, 2 + i % 2, (i * 3 + 1) % 4];
    tones.forEach((tone, j) => {
      paths[tone] += `M${corners[j]}L${center}L${corners[(j + 1) % 4]}Z`;
    });
    top = nextTop;
    bottom = nextBottom;
  }
  return paths;
}

const RankCrystal = memo(function RankCrystal({ width, active }: { width: number; active: boolean }) {
  const paths = useMemo(() => crystalPaths(width), [width]);
  return (
    <svg className="absolute left-0 top-0 h-full" width={width} viewBox={`0 0 ${width} 12`} preserveAspectRatio="none" aria-hidden>
      {paths.map((d, i) => (
        <path
          key={i}
          d={d}
          fill={i < 2 || i >= 4 ? highlight : "rgb(var(--c-overlay))"}
          opacity={[0.04, 0.32, 0.24, 0.46, 0.23, 0.42, 0.18, 0.34][i]}
          className={active && i >= 4 ? "motion-safe:animate-[growth-rank-facet_7s_ease-in-out_infinite] [[inert]_&]:[animation-play-state:paused]" : undefined}
          style={active && i >= 4 ? {
            animationDuration: `${5.5 + (i - 4) * 1.1}s`,
            animationDelay: `-${i * 1.7}s`,
          } : undefined}
        />
      ))}
    </svg>
  );
});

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
  settled = false,
}: {
  points: number;
  current: number;
  compact?: boolean;
  settled?: boolean;
}) {
  const { t } = useT();
  const [trackRef, { width }] = useElementSize<HTMLSpanElement>();
  const [scoreRef, { width: scoreWidth }] = useElementSize<HTMLSpanElement>();
  const staggerLabels = width > 0 && width < 480;
  const prestige = seasonPrestige(points);
  const inPrestige = prestige.star > 0;
  const scaleMax = inPrestige ? PRESTIGE_STAR_STEP : maxPoints;
  const reached = inPrestige ? prestige.into : points;
  const position = `${(reached / scaleMax) * 100}%`;
  const halfScore = `${scoreWidth / 2}px`;
  const palette = seasonRankColor(current);
  // Diamond and Genesis need the darker text tone mixed in on light themes.
  const color = `color-mix(in srgb, ${palette.name} 58%, ${palette.bar})`;
  const edge = `color-mix(in srgb, ${palette.name} 35%, ${palette.glow})`;
  const score = t["growth.rank.points"].replace("{points}", String(points));

  // A new star starts a fresh scale. Never animate backwards across the reset.
  return (
    <span key={prestige.star} className="block">
      {!compact && (
        <span className="relative block h-7">
          <span
            ref={scoreRef}
            className="absolute bottom-0 w-max -translate-x-1/2 whitespace-nowrap motion-safe:transition-[left] motion-safe:duration-500"
            style={{ left: `clamp(${halfScore}, ${position}, 100% - ${halfScore})` }}
          >
            <GrowthDisplayTitle as="span" tier="s" glowColor={palette.glow} className="text-primary">
              {points}
            </GrowthDisplayTitle>
          </span>
        </span>
      )}
      <span
        ref={compact ? undefined : trackRef}
        className={`relative flex items-center ${compact ? "h-3" : "h-6"}`}
        role="progressbar"
        aria-label={t["growth.rank.progress"]}
        aria-valuemin={0}
        aria-valuemax={scaleMax}
        aria-valuenow={reached}
        aria-valuetext={inPrestige ? `${score} · ${reached} / ${scaleMax}` : score}
      >
        <span
          aria-hidden
          className={`block w-full overflow-hidden bg-tint/[0.12] ${compact ? "h-1.5 -skew-x-[16deg] rounded-sm" : "h-3 rounded-[3px]"}`}
          style={{ maskImage: inPrestige ? undefined : compact ? compactMask : fullMask }}
        >
          <span
            className="relative block h-full overflow-hidden rounded-r-sm motion-safe:transition-[width] motion-safe:duration-500"
            style={{
              width: position,
              filter: compact ? undefined : "saturate(1.45) contrast(1.08)",
              backgroundImage: `linear-gradient(100deg, ${palette.name}, ${color} 65%, ${edge})`,
              boxShadow: `inset 0 1px color-mix(in srgb, ${highlight} 26%, transparent), inset 0 -1px rgb(var(--c-overlay) / 0.12)`,
            }}
          >
            {!compact && reached > 0 && (
              <>
                {width > 0 && <RankCrystal width={Math.ceil(width / 128) * 128} active={!settled} />}
                <span
                  className="absolute inset-0"
                  style={{
                    backgroundImage: `linear-gradient(to bottom, color-mix(in srgb, ${highlight} 32%, transparent), transparent 30%, transparent 65%, rgb(var(--c-overlay) / 0.22))`,
                    boxShadow: `inset -2px 0 color-mix(in srgb, ${highlight} 55%, transparent)`,
                  }}
                />
              </>
            )}
            {!settled && reached > 0 && (
              <span
                className={`absolute inset-0 hidden motion-safe:block [[inert]_&]:[animation-play-state:paused] ${compact ? "opacity-30 motion-safe:animate-[growth-rank-sheen_6s_ease-in-out_infinite]" : "opacity-25 motion-safe:animate-[growth-rank-sheen_10s_ease-in-out_infinite]"}`}
                style={{ backgroundImage: sheen }}
              />
            )}
          </span>
        </span>
      </span>
      {!compact && inPrestige && (
        <span className="relative mt-1 flex h-9 items-start justify-between text-caption tabular-nums">
          <span className="flex flex-col items-start gap-0.5">
            <span className="flex items-center gap-1 font-semibold text-primary">
              <Sparkle size={11} strokeWidth={1.5} fill="currentColor" />
              {prestige.star}
            </span>
            <span>0</span>
          </span>
          <span className="flex flex-col items-end gap-0.5">
            <span className="flex items-center gap-1 text-muted">
              <Sparkle size={11} strokeWidth={1.5} fill="none" />
              {prestige.star + 1}
            </span>
            <span>{scaleMax}</span>
          </span>
        </span>
      )}
      {!compact && !inPrestige && (
        <span className={`relative mt-1 block text-caption tabular-nums ${staggerLabels ? "h-[4.5rem]" : "h-9"}`}>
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
