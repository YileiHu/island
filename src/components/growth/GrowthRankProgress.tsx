import { Sparkle } from "lucide-react";
import { memo, useId, useMemo } from "react";
import { useT } from "../../i18n";
import { SEASON_RANK_COLORS, seasonRankColor, type SeasonRankColor } from "../../lib/colors";
import { PRESTIGE_STAR_STEP, SEASON_RANKS, seasonPrestige, seasonRankIndex } from "../../shared/seasonRank";
import { useElementSize } from "../useElementSize";
import { ENGRAVED_FONT, seasonTitleStyle } from "./displayTitle";

const maxPoints = SEASON_RANKS[SEASON_RANKS.length - 1].minimum + PRESTIGE_STAR_STEP;
const checkpoints = [...SEASON_RANKS, { key: null, minimum: maxPoints }];
const bands = SEASON_RANKS.map(({ minimum }, index) => ({
  start: minimum / maxPoints,
  end: checkpoints[index + 1].minimum / maxPoints,
}));
const rankFill = ({ name, bar }: SeasonRankColor) => `color-mix(in srgb, ${name} 58%, ${bar})`;
const highlight = "light-dark(rgb(var(--c-surface)), rgb(var(--c-tint)))";
const obsidian = (light: number) =>
  `color-mix(in srgb, light-dark(rgb(var(--c-strong)), rgb(var(--c-primary))) ${light}%, rgb(var(--c-overlay)))`;
// Age the badge gold with pewter so the setting stays quieter than the stones.
const gilt = `color-mix(in srgb, ${SEASON_RANK_COLORS.gold.bar} 42%, ${SEASON_RANK_COLORS.silver.bar})`;
const burnish = `color-mix(in srgb, ${gilt} 52%, ${highlight})`;
const patina = `color-mix(in srgb, ${gilt} 56%, ${obsidian(9)})`;
const recess = `color-mix(in srgb, ${gilt} 22%, ${obsidian(9)})`;

const compactSheen = `linear-gradient(78deg,
  transparent 22%,
  color-mix(in srgb, ${highlight} 45%, transparent) 43%,
  ${highlight} 49%,
  transparent 55%,
  color-mix(in srgb, ${highlight} 50%, transparent) 60%,
  transparent 77%)`;

// Stagger small groups of faces, with only two groups catching a bright glint.
const facetCycles = [
  { seconds: 6.7, delay: 1.2, peak: 0.68 },
  { seconds: 4.9, delay: 3.5, peak: 0.36 },
  { seconds: 7.6, delay: 0.6, peak: 0.42 },
  { seconds: 5.3, delay: 2.1, peak: 0.38 },
  { seconds: 7.9, delay: 5.8, peak: 0.72 },
  { seconds: 6.1, delay: 4.7, peak: 0.4 },
  { seconds: 4.4, delay: 0.9, peak: 0.34 },
  { seconds: 7.2, delay: 3.2, peak: 0.44 },
];
const staticTones = [0.04, 0.32, 0.24, 0.46];

// Build a strip of irregular crystals. Adjacent cells share their slanted
// edges. Coordinates depend only on the cell index, never on the score.
function crystalPaths(width: number) {
  const paths = Array<string>(staticTones.length + facetCycles.length).fill("");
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
    // Keep the pattern stable on resize without lighting every nth face together.
    const seed = Math.sin((i + 1) * 7.31) * 10000;
    const group = Math.floor((seed - Math.floor(seed)) * facetCycles.length);
    const tones = [staticTones.length + group, i % 3, 2 + i % 2, (i * 3 + 1) % 4];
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
    <g opacity=".32">
      {paths.map((d, i) => {
        if (!d) return null;
        const cycle = facetCycles[i - staticTones.length];
        if (!cycle) {
          return <path key={i} d={d} fill={i < 2 ? highlight : "rgb(var(--c-overlay))"} opacity={staticTones[i]} />;
        }
        return (
          <path
            key={i}
            d={d}
            fill={highlight}
            fillOpacity={cycle.peak}
            opacity={0.62}
            className={active ? "motion-safe:animate-[growth-rank-facet_7s_ease-in-out_infinite] [[inert]_&]:[animation-play-state:paused]" : undefined}
            style={active ? {
              animationDuration: `${cycle.seconds}s`,
              animationDelay: `-${cycle.delay}s`,
            } : undefined}
          />
        );
      })}
    </g>
  );
});

function RailMaterials({ id }: { id: string }) {
  return (
    <defs>
      {/* The upper lip faces the light. The lower lip catches it on its inner bevel. */}
      <linearGradient id={`${id}-rim`} x2="0" y2="1">
        <stop stopColor={patina} />
        <stop offset=".06" stopColor={burnish} />
        <stop offset=".105" stopColor={gilt} />
        <stop offset=".17" stopColor={patina} />
        <stop offset=".25" stopColor={recess} />
        <stop offset=".74" stopColor={recess} />
        <stop offset=".8" stopColor={patina} />
        <stop offset=".855" stopColor={gilt} />
        <stop offset=".92" stopColor={patina} />
        <stop offset="1" stopColor={recess} />
      </linearGradient>
      <linearGradient id={`${id}-reflection`} x2="1" y2=".07">
        <stop stopColor={recess} stopOpacity=".46" />
        <stop offset=".16" stopColor={burnish} stopOpacity=".24" />
        <stop offset=".25" stopColor={highlight} stopOpacity=".13" />
        <stop offset=".43" stopColor={recess} stopOpacity=".47" />
        <stop offset=".68" stopColor={gilt} stopOpacity=".12" />
        <stop offset=".81" stopColor={burnish} stopOpacity=".28" />
        <stop offset="1" stopColor={recess} stopOpacity=".55" />
      </linearGradient>
      {/* Keep the brushed grain off the animated facets and moving jewel. */}
      <filter id={`${id}-brushed`} x="0" y="-20%" width="100%" height="160%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency=".09 .68" numOctaves="2" seed="7" />
        <feColorMatrix type="saturate" values="0" />
        <feComposite in2="SourceAlpha" operator="in" />
        <feComposite in2="SourceGraphic" operator="arithmetic" k2=".15" k3=".92" />
        <feDropShadow dx="0" dy="1.8" stdDeviation="2" floodColor={obsidian(0)} floodOpacity=".27" />
      </filter>
      <linearGradient id={`${id}-channel`} x2="0" y2="1">
        <stop stopColor={obsidian(4)} />
        <stop offset=".44" stopColor={obsidian(12)} />
        <stop offset=".85" stopColor={obsidian(17)} />
        <stop offset="1" stopColor={obsidian(11)} />
      </linearGradient>
      <linearGradient id={`${id}-glass`} x2="0" y2="1">
        <stop stopColor={obsidian(3)} stopOpacity=".68" />
        <stop offset=".14" stopColor={obsidian(3)} stopOpacity=".23" />
        <stop offset=".28" stopColor={highlight} stopOpacity=".23" />
        <stop offset=".46" stopColor={highlight} stopOpacity=".04" />
        <stop offset=".64" stopColor={obsidian(4)} stopOpacity=".09" />
        <stop offset=".83" stopColor={highlight} stopOpacity=".17" />
        <stop offset="1" stopColor={obsidian(4)} stopOpacity=".43" />
      </linearGradient>
      <linearGradient id={`${id}-metal`} x1=".14" x2=".76" y2=".86">
        <stop stopColor={patina} />
        <stop offset=".24" stopColor={gilt} />
        <stop offset=".39" stopColor={burnish} />
        <stop offset=".54" stopColor={gilt} />
        <stop offset=".78" stopColor={patina} />
        <stop offset="1" stopColor={recess} />
      </linearGradient>
      {/* Only the small cast fittings need a height map. Light them after mirroring. */}
      <filter id={`${id}-relief`} x="-50%" y="-40%" width="200%" height="190%" colorInterpolationFilters="sRGB">
        <feGaussianBlur in="SourceAlpha" stdDeviation="1.15" result="height" />
        <feSpecularLighting in="height" surfaceScale="2.8" specularConstant=".65" specularExponent="15"
          lightingColor={burnish}>
          <feDistantLight azimuth="225" elevation="36" />
        </feSpecularLighting>
        <feComposite in2="SourceGraphic" operator="atop" />
        <feDropShadow dx=".45" dy="1.4" stdDeviation="1.25" floodColor={obsidian(0)} floodOpacity=".52" />
      </filter>
      <radialGradient id={`${id}-shadow`}>
        <stop stopColor={obsidian(1)} stopOpacity=".62" />
        <stop offset="1" stopColor={obsidian(1)} stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

/** Fixed-size metalwork, drawn about the centreline and mirrored at the far end. */
function RailOrnaments({ id }: { id: string }) {
  const metal = `url(#${id}-metal)`;
  return (
    <defs>
      <path id={`${id}-star`} d="M0 -7 Q.7 -.8 5 0 Q.7 .8 0 7 Q-.7 .8 -5 0 Q-.7 -.8 0 -7Z" />
      <g id={`${id}-leaf`}>
        <path d="M-21 0 C-13 -4 -19 -12 -9 -17 C-12 -9 -3 -15 3 -12 Q9 -9 25 -10
          C11 -9 4 -5 -3 -9 Q-11 -5 -12 0Z" fill={metal} />
        <path d="M-17 -2 Q-14 -11 -10 -15 C-11 -9 -5 -13 1 -12 Q-10 -12 -17 -2" fill={patina} opacity=".6" />
        <path d="M-10 -12 Q-8 -19 4 -17 Q0 -16 -1 -13 Q-7 -15 -10 -12" fill={metal} />
        <path d="M-12 -6 Q-7 -13 -1 -11 T15 -9 Q7 -8 -1 -10 T-12 -6" fill={burnish} opacity=".45" />
      </g>
      <g id={`${id}-finial`}>
        <use href={`#${id}-leaf`} />
        <use href={`#${id}-leaf`} transform="scale(1 -1)" />
        <ellipse cx="-3" cy="1" rx="19" ry="14" fill={`url(#${id}-shadow)`} />
        <path d="M-27 0 Q-9 -3 0 -13 Q5 -5 9 0 Q5 5 0 13 Q-9 3 -27 0Z" fill={metal} />
        <path d="M-25 0 Q-12 -3 -4 0 Q-11 1 -25 0" fill={burnish} opacity=".6" />
        <path d="M0 -10 Q11 0 0 10 Q-11 0 0 -10Z" fill={`url(#${id}-rim)`} />
        <ellipse rx="6" ry="10" fill={`url(#${id}-shadow)`} />
        <use href={`#${id}-star`} fill={metal} />
      </g>
      <path id={`${id}-claw`} d="M-6 -10 Q-2 -11 0 -14 Q2 -11 6 -10 C2 -9 2 -6 0 -3 C-2 -6 -2 -9 -6 -10Z" fill={metal} />
      <g id={`${id}-clasp`}>
        <ellipse rx="6" ry="15" fill={`url(#${id}-shadow)`} />
        <g filter={`url(#${id}-relief)`}>
          <use href={`#${id}-claw`} />
          <use href={`#${id}-claw`} transform="scale(1 -1)" />
        </g>
      </g>
    </defs>
  );
}

interface RailProps {
  position: string;
  width: number;
  palette: SeasonRankColor;
  active: boolean;
}

function ScoreJewel({ id, position, palette }: { id: string; position: string; palette: SeasonRankColor }) {
  return (
    <g className="motion-safe:transition-transform motion-safe:duration-500" style={{ transform: `translateX(${position})` }}>
      <defs>
        <linearGradient id={`${id}-seat`} x2=".24" y2="1">
          <stop stopColor={recess} />
          <stop offset=".54" stopColor={patina} />
          <stop offset=".84" stopColor={burnish} />
          <stop offset="1" stopColor={gilt} />
        </linearGradient>
        {/* Light entering at the upper left collects on the opposite side of the stone. */}
        <radialGradient id={`${id}-stone`} cx=".59" cy=".74" r=".72">
          <stop stopColor={`color-mix(in srgb, ${palette.glow} 58%, ${highlight})`} />
          <stop offset=".38" stopColor={palette.bar} />
          <stop offset=".79" stopColor={`color-mix(in srgb, ${palette.bar} 54%, ${obsidian(3)})`} />
          <stop offset="1" stopColor={`color-mix(in srgb, ${palette.bar} 24%, ${obsidian(3)})`} />
        </radialGradient>
        <radialGradient id={`${id}-glint`}>
          <stop stopColor={highlight} stopOpacity=".88" />
          <stop offset=".38" stopColor={highlight} stopOpacity=".42" />
          <stop offset="1" stopColor={highlight} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cy="2" rx="21" ry="18" fill={`url(#${id}-shadow)`} />
      <g filter={`url(#${id}-relief)`}>
        <path d="M0 -20 C2 -11 11 -7 11 0 S2 11 0 20 C-2 11 -11 7 -11 0 S-2 -11 0 -20Z"
          fill={`url(#${id}-metal)`} />
        <path d="M0 -15 Q17 0 0 15 Q-17 0 0 -15Z" fill={`url(#${id}-seat)`} />
      </g>
      <path d="M0 -12.5 Q14 0 0 12.5 Q-14 0 0 -12.5Z" fill={`url(#${id}-stone)`} />
      <ellipse transform="translate(-2.2 -4) rotate(28)" rx="2.8" ry="5.8" fill={`url(#${id}-glint)`} />
      <use href={`#${id}-star`} transform="translate(-2.5 -4.5) scale(.4)" fill={highlight} opacity=".8" />
    </g>
  );
}

function SeasonRail({ position, width, palette, active }: RailProps) {
  const id = useId();
  const crystalWidth = Math.ceil(width / 128) * 128;
  // No viewBox: the rail and its score use percentages, the fittings stay in CSS pixels.
  return (
    <svg aria-hidden className="pointer-events-none block w-full overflow-visible [filter:drop-shadow(0_0_4px_rgb(var(--c-overlay)/0.32))]" height="44">
      <RailMaterials id={id} />
      <RailOrnaments id={id} />
      <defs>
        <clipPath id={`${id}-earned`}>
          <rect width={position} height="12" className="motion-safe:transition-[width] motion-safe:duration-500" />
        </clipPath>
      </defs>
      <g transform="translate(0 22)">
        <g filter={`url(#${id}-brushed)`}>
          <rect width="100%" y="-12" height="24" fill={`url(#${id}-rim)`} />
          <rect width="100%" y="-12" height="24" fill={`url(#${id}-reflection)`} />
          <rect width="100%" y="-6" height="12" fill={`url(#${id}-channel)`} />
        </g>
        <g transform="translate(0 -6)" clipPath={`url(#${id}-earned)`}>
          {bands.map(({ start, end }, index) => (
            <rect key={start} x={`${start * 100}%`} width={`${(end - start) * 100}%`} height="12"
              fill={rankFill(seasonRankColor(index))} />
          ))}
          {crystalWidth > 0 && <RankCrystal width={crystalWidth} active={active} />}
          <rect width="100%" height="12" fill={`url(#${id}-glass)`} />
        </g>
        {bands.slice(1).map(({ start }) => (
          <use key={start} x={`${start * 100}%`} href={`#${id}-clasp`} />
        ))}
        <use href={`#${id}-finial`} filter={`url(#${id}-relief)`} />
        <g filter={`url(#${id}-relief)`}>
          <use href={`#${id}-finial`} transform="scale(-1 1)" x="-100%" />
        </g>
        <ScoreJewel id={id} position={position} palette={palette} />
      </g>
    </svg>
  );
}

/** Today's compact row retains the skewed six-pixel strip. */
function CompactRail({ position, width, palette, active }: RailProps) {
  const clipId = useId();
  const halfGap = 1 / Math.max(1, width);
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
          className="relative block h-full overflow-hidden rounded-r-sm motion-safe:transition-[width] motion-safe:duration-500"
          style={{
            width: position,
            backgroundImage: `linear-gradient(100deg, ${palette.name}, ${rankFill(palette)} 65%, ${edge})`,
            boxShadow: `inset 0 1px color-mix(in srgb, ${highlight} 26%, transparent), inset 0 -1px rgb(var(--c-overlay) / 0.12)`,
          }}
        >
          {active && (
            <span
              className="absolute inset-0 hidden opacity-30 motion-safe:block motion-safe:animate-[growth-rank-sheen_6s_ease-in-out_infinite] [[inert]_&]:[animation-play-state:paused]"
              style={{ backgroundImage: compactSheen }}
            />
          )}
        </span>
      </span>
    </>
  );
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
  const [trackRef, { width }] = useElementSize<HTMLSpanElement>();
  const [scoreRef, { width: scoreWidth }] = useElementSize<HTMLSpanElement>();
  const reached = Math.min(points, maxPoints);
  const position = `${(reached / maxPoints) * 100}%`;
  const palette = seasonRankColor(current);
  const Rail = compact ? CompactRail : SeasonRail;
  // The end ornaments leave room to centre both the score and the labels on the stops.
  const scoreInset = Math.max(0, scoreWidth / 2 - 28);
  const labelRows = !width || width >= 480 ? 1 : width >= 240 ? 2 : 3;

  return (
    <span className={compact ? "block" : "block px-7"}>
      {!compact && (
        <span className="relative block h-7">
          <span
            ref={scoreRef}
            className="absolute bottom-0 w-max -translate-x-1/2 whitespace-nowrap motion-safe:transition-[left] motion-safe:duration-500"
            style={{ left: `clamp(${scoreInset}px, ${position}, 100% - ${scoreInset}px)` }}
          >
            <span className="text-xl font-semibold tabular-nums" style={{ ...seasonTitleStyle, color: palette.name }}>
              {points}
            </span>
          </span>
        </span>
      )}
      <span
        ref={trackRef}
        className={compact ? "relative flex h-3 items-center" : "block"}
        role="progressbar"
        aria-label={t["growth.rank.progress"]}
        aria-valuemin={0}
        aria-valuemax={maxPoints}
        aria-valuenow={reached}
        aria-valuetext={t["growth.rank.points"].replace("{points}", String(points))}
      >
        <Rail position={position} width={width} palette={palette} active={!settled && reached > 0} />
      </span>
      {!compact && (
        <span className="relative mt-1 block text-meta font-medium tabular-nums"
          style={{ fontFamily: ENGRAVED_FONT, height: `${labelRows * 2.25}rem` }}>
          {checkpoints.map(({ key, minimum }, index) => {
            const selected = index === current;
            const earned = reached >= minimum;
            return (
              <span
                key={minimum}
                className={`absolute flex -translate-x-1/2 flex-col items-center whitespace-nowrap ${
                  selected ? "font-semibold" : earned ? "font-medium text-secondary" : "text-muted"
                }`}
                style={{
                  left: `${minimum / maxPoints * 100}%`,
                  top: `${(index % labelRows) / labelRows * 100}%`,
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
