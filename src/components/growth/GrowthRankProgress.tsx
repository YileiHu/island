import { useAnimatedValues } from "../../lib/useAnimatedValues";
import { Sparkle } from "lucide-react";
import { useId } from "react";
import { useT } from "../../i18n";
import { SEASON_RANK_COLORS, seasonRankColor, type SeasonRankColor } from "../../lib/colors";
import { PRESTIGE_STAR_STEP, SEASON_RANKS, seasonPrestige, seasonRankIndex } from "../../shared/seasonRank";
import { useElementSize } from "../useElementSize";
import { DISPLAY_TITLE_FONT_FAMILY } from "../../lib/displayTitle";
import DiamondRule from "../DiamondRule";
import DisplayTitle from "../DisplayTitle";
import { CapabilityLaurels } from "./CapabilityHeading";

const maxPoints = SEASON_RANKS[SEASON_RANKS.length - 1].minimum + PRESTIGE_STAR_STEP;
// Keep roughly 68px between neighbouring names, including in a staggered row.
const singleRowWidth = SEASON_RANKS.length * 68;
const positionOf = (points: number) => `${points / maxPoints * 100}%`;
const checkpoints = [...SEASON_RANKS, { key: null, minimum: maxPoints }].map(stop => ({
  ...stop,
  position: positionOf(stop.minimum),
}));
const bands = SEASON_RANKS.map(({ minimum }, index) => ({
  start: minimum / maxPoints,
  end: checkpoints[index + 1].minimum / maxPoints,
}));
const highlight = "light-dark(rgb(var(--c-surface)), rgb(var(--c-tint)))";

const compactSheen = `linear-gradient(78deg,
  transparent 22%,
  color-mix(in srgb, ${highlight} 45%, transparent) 43%,
  ${highlight} 49%,
  transparent 55%,
  color-mix(in srgb, ${highlight} 50%, transparent) 60%,
  transparent 77%)`;

interface RailProps {
  position: string;
  width: number;
  palette: SeasonRankColor;
}

function SeasonRail({ reached, width, position, palette }: RailProps & { reached: number }) {
  const narrow = width < singleRowWidth / 2;
  return (
    <span aria-hidden className="relative flex h-6 items-center" style={{ color: palette.name }}>
      {width >= 320 && (
        <>
          <span className="absolute right-full mr-4 flex w-7 opacity-60"><DiamondRule inheritColor /></span>
          <span className="absolute left-full ml-4 flex w-7 opacity-60"><DiamondRule inheritColor mirror /></span>
        </>
      )}
      <span className="absolute h-px w-full bg-faint/60" />
      <span
        data-season-fill
        className="absolute h-0.5 motion-safe:transition-[width] motion-safe:duration-emphasis"
        style={{
          width: position,
          backgroundImage: "linear-gradient(to right, color-mix(in srgb, currentColor 55%, transparent), currentColor)",
        }}
      />
      {checkpoints.map(({ minimum, position: left }) => {
        // Leave the moving diamond a clear outline when it crosses a stop.
        const distance = Math.abs(minimum - reached) / maxPoints * width;
        return (
          <span
            key={minimum}
            className={`absolute -translate-x-1/2 rotate-45 ring-base motion-safe:transition-opacity ${
              narrow ? "size-1.5 ring-1" : "size-[7px] ring-2"
            } ${
              reached >= minimum ? "bg-current" : "border border-faint bg-base"
            }`}
            style={{ left, opacity: distance < (narrow ? 11 : 15) ? 0 : 1 }}
          />
        );
      })}
      <span
        data-season-cursor
        className={`absolute grid -translate-x-1/2 rotate-45 place-items-center border border-current bg-base ring-base motion-safe:transition-[left] motion-safe:duration-emphasis ${
          narrow ? "size-2.5 ring-1" : "size-3 ring-2"
        }`}
        style={{ left: position }}
      >
        <span className={`bg-current ${narrow ? "size-1" : "size-1.5"}`} />
      </span>
    </span>
  );
}

/** Today's compact row retains the skewed six-pixel strip. */
function CompactRail({ position, width, palette, active }: RailProps & { active: boolean }) {
  const clipId = useId();
  const halfGap = 1 / Math.max(1, width);
  const fill = `color-mix(in srgb, ${palette.name} 58%, ${palette.bar})`;
  const edge = `color-mix(in srgb, ${palette.name} 35%, ${palette.glow})`;
  return (
    <>
      <svg aria-hidden width="0" height="0" className="absolute">
        <defs>
          <clipPath id={clipId} clipPathUnits="objectBoundingBox">
            {bands.map(({ start, end }, i) => {
              const left = start === 0 ? 0 : start + halfGap;
              const right = end === 1 ? 1 : end - halfGap;
              return (
                <rect key={i} x={left} width={Math.max(0, right - left)} height={1}
                  rx={halfGap * 1.5} ry={0.25} />
              );
            })}
          </clipPath>
        </defs>
      </svg>
      <span
        aria-hidden
        className="relative block h-1.5 w-full -skew-x-[16deg] overflow-hidden rounded-sm bg-tint/[0.12]"
        style={{ clipPath: width > 0 ? `url(#${clipId})` : undefined }}
      >
        <span
          className="relative block h-full overflow-hidden rounded-r-sm motion-safe:transition-[width] motion-safe:duration-emphasis"
          style={{
            width: position,
            backgroundImage: `linear-gradient(100deg, ${palette.name}, ${fill} 65%, ${edge})`,
            boxShadow: `inset 0 1px color-mix(in srgb, ${highlight} 26%, transparent), inset 0 -1px rgb(var(--c-overlay) / 0.12)`,
          }}
        >
          {active && (
            <span
              className="motion-sheen absolute inset-0 hidden opacity-30 motion-safe:block"
              style={{ backgroundImage: compactSheen }}
            />
          )}
        </span>
      </span>
    </>
  );
}

/** Isolate frame updates from the measured rail and its screen reader value. */
export function GrowthRankPoints({ points, withUnit = false }: { points: number; withUnit?: boolean }) {
  const { t } = useT();
  const [value] = useAnimatedValues([points], { initial: "target" });
  const display = value === points ? points : Math.round(value);
  return <span aria-hidden className="tabular-nums">{withUnit
    ? t["growth.rank.points"].replace("{points}", String(display))
    : display}</span>;
}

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
  const [containerRef, { width: available }] = useElementSize<HTMLSpanElement>();
  const [scoreRef, { width: scoreWidth }] = useElementSize<HTMLSpanElement>();
  const reached = Math.min(points, maxPoints);
  const position = positionOf(reached);
  const palette = seasonRankColor(current);
  // Allow the laurels to extend into the gutters, even at zero and after the first star.
  const gutter = compact ? 0 : Math.min(44, Math.round(available * 0.12));
  const width = available - 2 * gutter;
  const scoreInset = Math.max(0, scoreWidth / 2 - gutter);
  // Below two staggered rows, keep all names and thresholds in a wrapping key.
  const wrap = width > 0 && width < singleRowWidth / 2;
  const labelRows = width < singleRowWidth ? 2 : 1;

  return (
    <span ref={containerRef} className="block">
      {!compact && (
        <span aria-hidden className="relative mb-1 block h-8" style={{ marginInline: gutter }}>
          <span
            ref={scoreRef}
            data-season-cursor
            className="absolute bottom-0 flex w-max -translate-x-1/2 whitespace-nowrap motion-safe:transition-[left] motion-safe:duration-emphasis"
            style={{ left: `clamp(${scoreInset}px, ${position}, 100% - ${scoreInset}px)` }}
          >
            <CapabilityLaurels>
              <DisplayTitle as="span" tier="s" glowColor={palette.tint} style={{ color: palette.name }}>
                <GrowthRankPoints points={points} />
              </DisplayTitle>
            </CapabilityLaurels>
          </span>
        </span>
      )}
      <span
        className={compact ? "relative flex h-3 items-center" : "block"}
        style={{ marginInline: gutter }}
        role="progressbar"
        aria-label={t["growth.rank.progress"]}
        aria-valuemin={0}
        aria-valuemax={maxPoints}
        aria-valuenow={reached}
        aria-valuetext={t["growth.rank.points"].replace("{points}", String(points))}
      >
        {compact ? (
          <CompactRail position={position} width={width} palette={palette} active={!settled && reached > 0} />
        ) : (
          <SeasonRail position={position} width={width} palette={palette} reached={reached} />
        )}
      </span>
      {!compact && (
        <span
          className={`mt-1 text-meta font-medium tabular-nums ${
            wrap ? "flex flex-wrap justify-center gap-y-2" : "relative block"
          }`}
          style={{
            fontFamily: DISPLAY_TITLE_FONT_FAMILY,
            marginInline: wrap ? undefined : gutter,
            height: wrap ? undefined : `${labelRows * 2.25}rem`,
          }}
        >
          {checkpoints.map(({ key, minimum, position: left }, index) => {
            const selected = index === current;
            const earned = reached >= minimum;
            return (
              <span
                key={minimum}
                className={`flex flex-col items-center whitespace-nowrap ${wrap ? "w-[68px]" : "absolute -translate-x-1/2"} ${
                  selected ? "font-semibold" : earned ? "font-medium text-secondary" : "text-muted"
                }`}
                style={{
                  left: wrap ? undefined : left,
                  top: wrap ? undefined : `${(index % labelRows) / labelRows * 100}%`,
                  color: selected ? palette.name : undefined,
                }}
              >
                {key ? (
                  <span className={width >= 560 ? "uppercase tracking-[0.08em]" : undefined}>
                    {t[`growth.rank.${key}`]}
                  </span>
                ) : (
                  <span className="flex items-center gap-1" style={{ color: earned ? SEASON_RANK_COLORS.gold.name : undefined }}>
                    <Sparkle size={11} fill={earned ? "currentColor" : "none"} />
                    1
                  </span>
                )}
                <span className={`text-meta ${selected ? "" : "font-normal text-muted"}`}>{minimum}</span>
              </span>
            );
          })}
        </span>
      )}
    </span>
  );
}
