// Dev-only overview of the final grade treatment: the shifted C–SS ramp, the
// SSS 至高天 black + rainbow marks, the level bar and the hidden Stripe Loop
// experiment. Rendered inside a single showcase card.

import { useId, type CSSProperties } from "react";
import GrowthGradeMark, {
  GRADE_MARK_FONT_FAMILY,
  GRADE_MARK_FONT_WEIGHT,
  GRADE_MARK_TRACKING,
} from "../components/growth/GrowthGradeMark";
import GrowthLevelBar from "../components/growth/GrowthLevelBar";
import { LEVEL_GRADES, levelGrade } from "../lib/growth";
import {
  SOVEREIGN_FILL,
  SOVEREIGN_LETTER,
  SOVEREIGN_RAINBOW_CONIC,
  SOVEREIGN_RAINBOW_STOPS,
  gradeColor,
} from "../lib/colors";

function SectionLabel({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className="text-caption font-medium text-primary">{title}</span>
      <span className="text-meta text-faint">{hint}</span>
    </div>
  );
}

function SssRadarDot() {
  const rainbowId = `sss-dot-${useId().replace(/:/g, "")}`;
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" role="img" aria-label="至高天雷达顶点">
      <defs>
        <linearGradient id={rainbowId} x1="0" y1="0" x2="1" y2="1">
          {SOVEREIGN_RAINBOW_STOPS.map(([offset, color]) => (
            <stop key={offset} offset={offset} stopColor={color} />
          ))}
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="13" fill={SOVEREIGN_FILL} opacity="0.22" />
      <circle
        cx="20"
        cy="20"
        r="8"
        fill={SOVEREIGN_FILL}
        stroke={`url(#${rainbowId})`}
        strokeWidth="1.8"
      />
      <circle cx="20" cy="20" r="2" fill={SOVEREIGN_LETTER} opacity="0.85" />
    </svg>
  );
}

function CapabilityChipPreview({ level, name }: { level: number; name: string }) {
  const grade = levelGrade(level);
  const palette = gradeColor(grade);
  const isSovereign = grade === "SSS";
  const chipStyle: CSSProperties = isSovereign
    ? {
        backgroundColor: SOVEREIGN_FILL,
        backgroundImage: `linear-gradient(${SOVEREIGN_FILL}, ${SOVEREIGN_FILL}), ${SOVEREIGN_RAINBOW_CONIC}`,
        backgroundClip: "padding-box, border-box",
        backgroundOrigin: "border-box",
        borderColor: "transparent",
        borderWidth: 1.5,
        borderStyle: "solid",
        color: SOVEREIGN_LETTER,
      }
    : {
        backgroundColor: palette.bg,
        borderColor: `color-mix(in srgb, ${palette.name} 42%, transparent)`,
        borderWidth: 1.5,
        color: "rgb(var(--c-primary))",
      };
  return (
    <span
      className="relative inline-flex h-6 max-w-full items-center gap-1.5 overflow-hidden rounded-chip border px-2 text-caption"
      style={chipStyle}
    >
      <span className="min-w-0 truncate">{name}</span>
      <span
        className="flex-shrink-0"
        style={{
          color: isSovereign ? SOVEREIGN_LETTER : palette.name,
          fontFamily: GRADE_MARK_FONT_FAMILY,
          fontWeight: GRADE_MARK_FONT_WEIGHT,
          letterSpacing: GRADE_MARK_TRACKING,
        }}
      >
        {grade}
      </span>
    </span>
  );
}

// Hidden variant: keep this seamless Stripe Loop in the dev gallery for later
// use, but do not wire it into business UI.
const LOOP_PINK = SOVEREIGN_RAINBOW_STOPS[0][1];
const LOOP_GOLD = SOVEREIGN_RAINBOW_STOPS[1][1];
const LOOP_GREEN = SOVEREIGN_RAINBOW_STOPS[2][1];
const LOOP_BLUE = SOVEREIGN_RAINBOW_STOPS[3][1];
const LOOP_VIOLET = SOVEREIGN_RAINBOW_STOPS[4][1];
const LOOP_ORANGE = `color-mix(in srgb, ${LOOP_PINK} 50%, ${LOOP_GOLD})`;
const LOOP_CYAN = `color-mix(in srgb, ${LOOP_GREEN} 50%, ${LOOP_BLUE})`;
const LOOP_COLORS = [
  LOOP_PINK,
  LOOP_ORANGE,
  LOOP_GOLD,
  LOOP_GREEN,
  LOOP_CYAN,
  LOOP_BLUE,
  LOOP_VIOLET,
];

const TILE_W = 480;
const TILE_H = 96;
const TILE_BOUNDARIES = [16, 82, 130, 202, 244, 322, 372, 464];
const TILE_AMPS = [12, 8, 14, 10, 16, 9, 13, 7];
const TILE_PHASES = [0.2, 1.4, 2.2, 0.9, 3.0, 1.7, 2.6, 0.5];

function boundaryPointArray(index: number): [number, number][] {
  const baseX = TILE_BOUNDARIES[index];
  const amp = TILE_AMPS[index];
  const phase = TILE_PHASES[index];
  const points: [number, number][] = [];
  for (let y = 0; y <= TILE_H; y += 8) {
    const x = baseX + Math.sin((y / TILE_H) * Math.PI * 2 + phase) * amp;
    points.push([Number(x.toFixed(1)), y]);
  }
  return points;
}

function boundaryPoints(index: number): string {
  return boundaryPointArray(index)
    .map(([x, y]) => `${x} ${y}`)
    .join(" L ");
}

function stripeBandPath(index: number): string {
  const left = boundaryPoints(index);
  const right = boundaryPoints(index + 1);
  const rightReversed = right
    .split(" L ")
    .reverse()
    .join(" L ");
  return `M ${left} L ${rightReversed} Z`;
}

function StripeLoopLayer() {
  const id = useId().replace(/:/g, "");
  const tileId = `stripe-tile-${id}`;
  return (
    <svg
      aria-hidden
      className="sss-stripe-loop pointer-events-none absolute inset-y-0 left-0 h-full w-[300%]"
      viewBox="0 0 1440 96"
      preserveAspectRatio="none"
    >
      <defs>
        <g id={tileId}>
          <rect width={TILE_W} height={TILE_H} fill={LOOP_PINK} />
          {TILE_BOUNDARIES.slice(0, -1).map((_, index) => (
            <path
              key={`band-${index}`}
              d={stripeBandPath(index)}
              fill={LOOP_COLORS[index % LOOP_COLORS.length]}
            />
          ))}
        </g>
      </defs>
      <rect width="1440" height="96" fill={LOOP_PINK} />
      {[0, 1, 2].map((copy) => (
        <use key={copy} href={`#${tileId}`} x={copy * TILE_W} />
      ))}
    </svg>
  );
}

function StripeLoopBadge() {
  return (
    <span
      className="relative inline-flex h-5 items-center justify-center overflow-hidden rounded-chip border px-1.5 text-meta font-medium leading-none"
      style={{
        backgroundColor: SOVEREIGN_FILL,
        borderColor: `color-mix(in srgb, ${SOVEREIGN_LETTER} 22%, transparent)`,
      }}
    >
      <StripeLoopLayer />
      <span
        className="relative z-10"
        style={{
          color: SOVEREIGN_LETTER,
          textShadow: `0 1px 2px ${SOVEREIGN_FILL}cc`,
          fontFamily: GRADE_MARK_FONT_FAMILY,
          fontWeight: GRADE_MARK_FONT_WEIGHT,
          letterSpacing: GRADE_MARK_TRACKING,
        }}
      >
        SSS
      </span>
    </span>
  );
}

function StripeLoopChip({ name }: { name: string }) {
  return (
    <span
      className="relative inline-flex h-6 max-w-full items-center gap-1.5 overflow-hidden rounded-chip border px-2 text-caption"
      style={{
        backgroundColor: SOVEREIGN_FILL,
        borderColor: `color-mix(in srgb, ${SOVEREIGN_LETTER} 22%, transparent)`,
      }}
    >
      <StripeLoopLayer />
      <span
        className="relative z-10 flex min-w-0 items-center gap-1.5"
        style={{ color: SOVEREIGN_LETTER, textShadow: `0 1px 2px ${SOVEREIGN_FILL}cc` }}
      >
        <span className="min-w-0 truncate">{name}</span>
        <span
          className="flex-shrink-0"
          style={{
            fontFamily: GRADE_MARK_FONT_FAMILY,
            fontWeight: GRADE_MARK_FONT_WEIGHT,
            letterSpacing: GRADE_MARK_TRACKING,
          }}
        >
          SSS
        </span>
      </span>
    </span>
  );
}

export default function GradeColorPreview() {
  return (
    <div className="space-y-6">
      <style>{`
        @keyframes sss-stripe-loop {
          from { transform: translateX(-33.3333%); }
          to { transform: translateX(0); }
        }
        .sss-stripe-loop {
          animation: sss-stripe-loop 18s linear infinite;
          will-change: transform;
        }
        @media (prefers-reduced-motion: reduce) {
          .sss-stripe-loop {
            animation: none;
            transform: translateX(0);
          }
        }
      `}</style>

      <section>
        <SectionLabel
          title="裸字 · text / display / hero"
          hint="C–SS 下移一档；SSS 白字 + 自适应光晕，不描边；hero 64px 只用于能力详情"
        />
        <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-2">
          {LEVEL_GRADES.map((_grade, index) => (
            <GrowthGradeMark key={index} level={index + 1} showName />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-6">
          <GrowthGradeMark level={6} variant="hero" />
          <GrowthGradeMark level={4} variant="hero" />
          <span className="text-meta text-faint">hero · 64px</span>
        </div>
      </section>

      <section>
        <SectionLabel
          title="chip · 六档"
          hint="h-5 GlowBadge；SSS 黑底 + 1.5px 彩虹外框"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {LEVEL_GRADES.map((_grade, index) => (
            <GrowthGradeMark key={index} level={index + 1} variant="chip" />
          ))}
        </div>
      </section>

      <section>
        <SectionLabel
          title="SSS 至高天 · 特殊承载"
          hint="黑底 + 彩虹；等级条用线性彩虹 + 白光"
        />
        <div className="mt-3 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <GrowthGradeMark level={6} variant="display" showName />
            <p className="text-meta text-faint">display · 白字 + 自适应光晕</p>
          </div>
          <div className="space-y-2">
            <SssRadarDot />
            <p className="text-meta text-faint">雷达顶点 · 黑点 + 彩虹环</p>
          </div>
          <div className="space-y-2">
            <GrowthLevelBar level={6} />
            <p className="text-meta text-faint">等级条 · 线性彩虹 + 白光</p>
          </div>
          <div className="space-y-2">
            <CapabilityChipPreview level={6} name="知识体系构建" />
            <CapabilityChipPreview level={5} name="逻辑与谬误识别" />
            <p className="text-meta text-faint">能力 chip · 整枚等级材质</p>
          </div>
        </div>
      </section>

      <section>
        <SectionLabel
          title="等级条 · sm / lg / track"
          hint="圆角斜切；目标等级内描边；track 为可选轨道"
        />
        <div className="mt-3 flex flex-wrap items-start gap-8">
          <div className="space-y-2">
            <GrowthLevelBar size="lg" level={3} targetLevel={5} showScale />
            <p className="text-meta text-faint">lg · L3 → 目标 L5</p>
          </div>
          <div className="space-y-2">
            <GrowthLevelBar size="lg" level={3} targetLevel={5} showScale track />
            <p className="text-meta text-faint">lg · track 轨道（能力摘要）</p>
          </div>
          <div className="space-y-2">
            <div className="flex flex-col gap-2">
              <GrowthLevelBar level={1} />
              <GrowthLevelBar level={3} targetLevel={5} />
              <GrowthLevelBar level={6} />
            </div>
            <p className="text-meta text-faint">sm · L1 / L3 → L5 / L6</p>
          </div>
        </div>
      </section>

      <section>
        <SectionLabel
          title="Stripe Loop · 隐藏款"
          hint="二方连续 + 单向滚动，未接入业务"
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <StripeLoopBadge />
          <StripeLoopChip name="知识体系构建" />
        </div>
        <p className="mt-2 text-meta text-faint">
          保留实验；如果后面采用，建议预渲染 tile，只用于详情 hero 或选中态。
        </p>
      </section>

      <p className="text-meta text-faint">
        字体 Orbitron（SIL OFL 1.1）+ 900 字重；text / display 是裸字，chip 用共享
        GlowBadge；size 只影响 text，display 固定 20px。
      </p>
    </div>
  );
}
