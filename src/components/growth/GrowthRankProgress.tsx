import { useId } from "react";
import { useAnimatedValues } from "../../lib/useAnimatedValues";
import { useT } from "../../i18n";
import { seasonRankColor } from "../../lib/colors";
import { PRESTIGE_STAR_STEP, SEASON_RANKS, seasonPrestige, seasonRankIndex } from "../../shared/seasonRank";
import styles from "./ExpeditionBoard.module.css";

const maxPoints = SEASON_RANKS[SEASON_RANKS.length - 1].minimum + PRESTIGE_STAR_STEP;
const thresholds = [...SEASON_RANKS.map(rank => rank.minimum), maxPoints];
// Each cubic ends at a rank threshold. The switchbacks have different lengths
// but take the same number of points to climb.
type Point = [number, number];
const start: Point = [51, 134];
const climbs: [Point, Point, Point][] = [
  [[69, 130], [72, 108], [96, 115]],
  [[115, 121], [119, 134], [144, 124]],
  [[180, 110], [155, 95], [191, 91]],
  [[211, 89], [217, 111], [242, 102]],
  [[284, 87], [241, 78], [280, 69]],
  [[301, 64], [307, 88], [331, 79]],
  [[379, 61], [343, 55], [386, 34]],
];
const camps = [start, ...climbs.map(([, , end]) => end)];
const legs = climbs.map(([a, b, end]) => `C${a} ${b} ${end}`);
const route = `M${start}${legs.join("")}`;

function trailAt(points: number) {
  const i = seasonRankIndex(points);
  const t = (points - thresholds[i]) / (thresholds[i + 1] - thresholds[i]);
  const between = ([x, y]: Point, [u, v]: Point): Point => [x + (u - x) * t, y + (v - y) * t];
  // Split this cubic at t (de Casteljau). The ink and the pole share the
  // exact endpoint without querying SVG geometry on every animation frame.
  const [a, b, end] = climbs[i];
  const left = between(camps[i], a);
  const middle = between(a, b);
  const bend = between(left, middle);
  const flag = between(bend, between(middle, between(b, end)));
  return { flag, ink: `M${start}${legs.slice(0, i).join("")}C${left} ${bend} ${flag}` };
}

export function GrowthRankStatus({ points }: { points: number }) {
  const { t } = useT();
  const next = SEASON_RANKS[seasonRankIndex(points) + 1];
  if (next) {
    return t["growth.rank.next"]
      .replace("{rank}", t[`growth.rank.${next.key}`])
      .replace("{points}", String(next.minimum - points));
  }
  const prestige = seasonPrestige(points);
  return t["growth.rank.prestigeNext"]
    .replace("{star}", String(prestige.star + 1))
    .replace("{points}", String(prestige.remaining));
}

export function GrowthRankPoints({ points }: { points: number }) {
  const { t } = useT();
  const [value] = useAnimatedValues([points], { initial: "target" });
  return <span className="tabular-nums">{t["growth.rank.points"].replace("{points}", String(Math.round(value)))}</span>;
}

/** The season trail and the challenge campsite share this mountain range. */
export function Relief() {
  const id = useId();
  return (
    <g className={styles.relief} fill="currentColor">
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" width="4" height="4" patternTransform="rotate(32)">
          <path d="M0 0V4" stroke="currentColor" strokeWidth="1.4" />
        </pattern>
        <path id={`${id}-fir`} d="M0 0 -4 10 -2 9 -6 17 -3 16 -8 25H-1V29H1V25H8L3 16 6 17 2 9 4 10Z" />
      </defs>
      <circle cx="224" cy="54" r="36" fill="var(--accent-2-text)" opacity=".19" />
      <g stroke="currentColor" strokeLinecap="round" fill="none" opacity=".52">
        <path d="M248 17q6-2 10 4 3-8 12-8m9-9q5-1 8 3 3-6 9-5M228 29q4-1 6 2 1-4 6-4" />
        <path d="M175 42h35m10 0h7m17 12h23m-12 4h29M70 94h33m-19-5h29" opacity=".52" />
      </g>
      <path opacity=".14" d="M5 139 52 110 73 99 85 102 109 81 117 83 150 51 160 63 170 62 213 98 227 92 270 52 285 59 311 31 326 53 334 51 390 111 427 146H5Z" />
      <path opacity=".27" d="M37 134 73 99 65 119 92 107 68 145ZM150 51 140 77 155 67 152 81 171 62 188 83 206 100 124 136 132 95 114 113ZM311 31 316 59 309 55 306 71 279 89 271 81 289 67Z" />
      <path opacity=".2" d="M15 141 93 119 116 102 139 108 178 79 197 85 225 76 241 87 283 56 305 73 332 65 347 53 356 55 386 34 415 77 437 130 424 149 90 150Z" />
      <path fill={`url(#${id})`} opacity=".6" d="M112 144 178 79 163 112 195 97 179 130ZM215 126 283 56 271 94 253 108 261 107 239 133ZM301 118 347 53 357 57 386 34 368 70 376 65 341 103 345 87Z" />
      <path opacity=".26" d="M386 34 398 79 390 72 404 101 392 94 404 121 364 113 324 139 419 132 427 104 410 69ZM283 56 300 97 285 88 299 112 280 103 269 129 331 99 314 83Z" />
      <path d="M3 147 44 133 81 137 119 131 156 140 194 116 229 128 267 115 295 118 341 98 370 119 409 98 439 120V149L366 153 310 148 210 155 129 150Z" opacity=".23" />
      <g opacity=".68">
        {[ [12, 116, .95], [29, 120, .7], [45, 108, 1], [57, 122, .56],
          [165, 117, .86], [178, 110, .82], [355, 105, 1.3], [370, 119, .87],
          [397, 97, 1.44], [415, 80, 1.95], [430, 111, 1.08],
        ].map(([x, y, scale]) => (
          <use key={x} href={`#${id}-fir`} transform={`translate(${x} ${y}) scale(${scale})`} />
        ))}
      </g>
      <path d="M9 149h66m-49 4h34m16 0h42m178 3h52m18-3h60m-67 6h23" fill="none" stroke="currentColor" opacity=".46" />
    </g>
  );
}

export function SurveyFlag({ moving }: { moving: boolean }) {
  const fold = useId();
  return (
    <g>
      <defs>
        <linearGradient id={fold} x1="1" x2="0" y2=".12">
          <stop stopColor="rgb(var(--c-overlay))" stopOpacity=".28" />
          <stop offset=".2" stopColor="var(--glint)" stopOpacity=".13" />
          <stop offset=".53" stopColor="rgb(var(--c-overlay))" stopOpacity=".22" />
          <stop offset="1" stopColor="rgb(var(--c-overlay))" stopOpacity="0" />
        </linearGradient>
        <path id={`${fold}-cloth`} d="M-.6 -39 Q-6 -40.5 -13 -37.5 T-34 -35.5 L-17 -29 Q-6 -23 -.6 -23.5Z" />
      </defs>
      <ellipse cx="2" cy="2" rx="8" ry="2.4" fill="rgb(var(--c-overlay))" opacity="var(--grain)" fillOpacity=".24" />
      <path d="M0 0V-42" stroke="rgb(var(--c-primary))" strokeWidth="1.8" />
      <path d="M-.55 -6V-42" stroke="var(--foil)" strokeWidth=".6" />
      {/* A tapered strip of cloth trails behind the survey pole. */}
      <g className={styles.pennant} data-moving={moving || undefined}>
        <use href={`#${fold}-cloth`} fill="color-mix(in srgb, currentColor 76%, rgb(var(--c-primary)))" />
        <use href={`#${fold}-cloth`} fill={`url(#${fold})`} opacity="var(--grain)" />
        <path d="M-2.4 -39V-23.6" stroke="var(--foil)" strokeWidth=".8" opacity=".68" />
      </g>
      <circle r="5.6" fill="var(--stock)" stroke="currentColor" strokeWidth="2" />
      <circle r="2.1" fill="currentColor" />
    </g>
  );
}

export default function GrowthRankProgress({ points, current }: { points: number; current: number }) {
  const { t } = useT();
  const trailInk = useId();
  const target = Math.min(points, maxPoints);
  const [value] = useAnimatedValues([target], { initial: "target" });
  const { flag: [x, y], ink } = trailAt(value);
  const color = seasonRankColor(current).name;
  return (
    <svg viewBox="0 -26 440 192" className="block w-full text-secondary"
      role="progressbar" aria-label={t["growth.rank.progress"]} aria-valuemin={0} aria-valuemax={maxPoints}
      aria-valuenow={target} aria-valuetext={t["growth.rank.points"].replace("{points}", String(points))}>
      <defs>
        <linearGradient id={trailInk} gradientUnits="userSpaceOnUse" x1={start[0]} y1={start[1]} x2={x} y2={y}>
          <stop stopColor={`color-mix(in srgb, currentColor 72%, ${color})`} />
          <stop offset="1" stopColor={`color-mix(in srgb, ${color} 78%, rgb(var(--c-primary)))`} />
        </linearGradient>
      </defs>
      <Relief />
      <g strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d={route} stroke="var(--stock)" strokeWidth="6.5" opacity=".84" />
        <path d={route} stroke="currentColor" strokeWidth="2.1" strokeDasharray="3.5 5.5" />
        {/* Knock out the dashes beneath the fine ink without shifting the pattern ahead. */}
        <path d={ink} stroke="var(--stock)" strokeWidth="3.8" />
        <path d={ink} stroke={`url(#${trailInk})`} strokeWidth="2.15" />
      </g>
      {camps.map(([cx, cy], i) => {
        const reached = value >= thresholds[i];
        const rank = SEASON_RANKS[i];
        const label = rank ? t[`growth.rank.${rank.key}`] : "✦";
        const score = t["growth.rank.points"].replace("{points}", String(thresholds[i]));
        return (
          <g key={cx} data-tooltip={`${label} · ${score}`}>
            <circle cx={cx} cy={cy} r="5.5" fill="var(--stock)" />
            {reached
              ? <circle cx={cx} cy={cy} r="3" fill={`url(#${trailInk})`} />
              : <circle cx={cx} cy={cy} r="3.7" strokeWidth="1.6" stroke="currentColor" fill="var(--stock)" />}
            <circle cx={cx} cy={cy} r="10" fill="transparent" />
          </g>
        );
      })}
      <g transform={`translate(${x} ${y})`} pointerEvents="none" style={{ color }}>
        <SurveyFlag moving={value !== target} />
      </g>
    </svg>
  );
}
