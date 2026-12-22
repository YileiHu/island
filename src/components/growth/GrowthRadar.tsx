import { useId, useMemo, useState } from "react";
import { useT } from "../../i18n";
import { useAnimatedValues } from "../../lib/useAnimatedValues";
import { useElementSize } from "../useElementSize";
import { levelGrade, scoreLevel } from "../../lib/growth";
import {
  SSS_FILL,
  SSS_LETTER,
  SSS_RAINBOW_STOPS,
  gradeColor,
} from "../../lib/colors";
import GrowthGradeMark, {
  GRADE_MARK_FONT_FAMILY,
  GRADE_MARK_FONT_WEIGHT,
  GRADE_MARK_TRACKING,
} from "./GrowthGradeMark";
import GrowthDomainBadge from "./GrowthDomainBadge";

export interface RadarAxis {
  id: number;
  label: string;
  /** 0-100 centre; null when there is nothing to plot. */
  score: number | null;
  /**
   * 0-100 target level centre. When any axis sets one, the radar draws a
   * dashed, lightly filled backing polygon underneath the actual shape.
   * Axes without a target follow their own `score`, so the dashed outline
   * hugs the solid one where no goal has been set.
   */
  targetScore?: number | null;
  /** Optional extra shown in the tooltip (capability count). */
  count?: number;
  /** Per-axis label colour (domains pass their palette colour). */
  color?: string;
}

interface Props {
  axes: RadarAxis[];
  /**
   * Size used for the first paint, before `useElementSize` reports the box.
   * Small cards should pass a smaller value so the initial square does not
   * overflow them (a 320px square inside a ~200px card makes the scroll
   * container flash a scrollbar for one frame).
   */
  fallbackSize?: number;
  /** Keep the same plot scale when switching between overview and domains. */
  stableRadius?: boolean;
  /** Stroke colour, defaults to the accent token. */
  color?: string;
  /** Tints the label chips (border + text); neutral when omitted. */
  chipColor?: string;
  /**
   * Change this to replay the grow-from-zero animation; ordinary target
   * changes still morph from the current shape.
   */
  replayKey?: string | number;
  /** The surrounding page already owns its entrance. */
  enterAtTarget?: boolean;
  onAxisClick?: (id: number) => void;
  ariaLabel?: string;
}

const MAX_BOX = 520;
/**
 * Neutral grid and spokes; grade colour lives on dots and letters only.
 * `--c-line` sits almost on top of the card surface, so the grid uses the
 * stronger border token instead; otherwise opacity changes are invisible.
 */
const AXIS_STROKE = "rgb(var(--c-strong) / 0.65)";
const LEADER_STROKE = "rgb(var(--c-line) / 0.7)";
const CHIP_GAP = 4;
/** Lead line between the ring vertex and the chip. */
const CHIP_LEAD = 14;
/** Keep the chip rectangle this far inside the square, so nothing is clipped. */
const CHIP_EDGE_PAD = 2;
/** Shortening stops here: below two characters a label says nothing. */
const MIN_CHIP_CHARS = 2;

function gradePalette(score: number | null) {
  const level = scoreLevel(score);
  if (level === null) return null;
  const grade = levelGrade(level);
  return { grade, ...gradeColor(grade) };
}

function polar(index: number, count: number, radius: number): [number, number] {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
}

function fractionOf(value: number | null): number {
  return Math.max(0, Math.min(1.25, (value ?? 0) / 100));
}

interface ChipLayout {
  id: number;
  index: number;
  text: string;
  width: number;
  halfExtent: number;
  x: number;
  y: number;
}

/**
 * Single radar used by the overview (six domains) and the capability cards
 * (a domain's capabilities). Chip labels start as the full name, get shortened
 * one character at a time when two chips would overlap, and the polygon radius
 * is derived from the label band so the chips stay inside the square. Without
 * labels the band is freed up and the polygon grows instead.
 */
export default function GrowthRadar({
  axes,
  fallbackSize = 320,
  stableRadius = false,
  color = "var(--accent)",
  chipColor,
  replayKey,
  enterAtTarget = false,
  onAxisClick,
  ariaLabel,
}: Props) {
  const { t } = useT();
  const rainbowId = `radar-rainbow-${useId().replace(/:/g, "")}`;
  const [hovered, setHovered] = useState<number | null>(null);
  const [ref, measured] = useElementSize<HTMLDivElement>({ measureOnMount: enterAtTarget });
  // Keep the solid and target polygons on a single clock. Different axes
  // must never interpolate between unrelated capabilities at the same index.
  const hasTarget = axes.some(axis => axis.targetScore != null);
  const scores = axes.map(axis => axis.score ?? 0);
  const vector = useAnimatedValues(
    scores.concat(axes.map(axis => axis.targetScore ?? axis.score ?? 0)),
    {
      replayKey: JSON.stringify([replayKey, axes.map(axis => axis.id)]),
      initial: enterAtTarget ? "target" : "zero",
    },
  );
  const animated = vector.slice(0, axes.length);
  const animatedTargets = vector.slice(axes.length);

  const box = Math.max(
    150,
    Math.min(MAX_BOX, Math.min(measured.width || fallbackSize, measured.height || fallbackSize)),
  );
  const center = box / 2;
  // In a wide chronicle pane, side labels can use the space outside the square.
  const halfWidth = stableRadius ? Math.max(center, measured.width / 2) : center;
  const ringCount = 6;
  const chipFont = box >= 300 ? 12 : box >= 240 ? 11 : 10;
  const chipHeight = 20; // Badge h-5
  // A short lead line on tiny cards: every pixel of label band counts there.
  const chipLead = box < 240 ? 8 : CHIP_LEAD;
  const labelSignature = axes.map((axis) => `${axis.id}:${axis.label}`).join("|");

  const { radius, chips } = useMemo<{ radius: number; chips: ChipLayout[] }>(() => {
    // Reserve room for two characters and an ellipsis on the sides.
    const chipPadding = 20;
    const labelWidth = Math.min(4 * chipFont, Math.max(3 * chipFont, box * 0.11));
    const labelBand = chipPadding + labelWidth + chipLead + CHIP_EDGE_PAD + 1;
    // Floor: below this the rings and the dots collapse into each other.
    const minRadius = Math.max(16, box * 0.12);
    const verticalBand = chipLead + chipHeight + CHIP_EDGE_PAD + chipFont;
    const baseRadius = stableRadius
      ? Math.max(minRadius, Math.min(halfWidth - labelBand, center - verticalBand))
      : box * (box < 240 ? 0.32 : 0.38);
    if (axes.length < 3) return { radius: baseRadius, chips: [] };

    // Skip impossible widths before the iterative collision pass.
    const maxChars = Math.ceil(box / (chipFont * 0.76));
    const items = axes.map((axis, index) => ({
      id: axis.id,
      index,
      full: [...axis.label],
      chars: [...axis.label].slice(0, maxChars),
      angle: -Math.PI / 2 + (index * 2 * Math.PI) / axes.length,
    }));

    const measureWidth = (chars: string[], truncated: boolean) =>
      chars.reduce(
        (sum, char) => sum + ((char.codePointAt(0) ?? 0) >= 0x2e80 ? chipFont : chipFont * 0.76),
        0,
      ) +
      chipPadding +
      (truncated ? chipFont : 0);

    const layout = (radiusNow: number): ChipLayout[] =>
      items.map((item) => {
        const truncated = item.chars.length < item.full.length;
        const width = measureWidth(item.chars, truncated);
        const halfExtent =
          (width / 2) * Math.abs(Math.cos(item.angle)) +
          (chipHeight / 2) * Math.abs(Math.sin(item.angle));
        const distance = radiusNow + chipLead + halfExtent;
        return {
          id: item.id,
          index: item.index,
          text: item.chars.join("") + (truncated ? "…" : ""),
          width,
          halfExtent,
          x: center + distance * Math.cos(item.angle),
          y: center + distance * Math.sin(item.angle),
        };
      });

    /** Worst chip↔chip collision whose longer side can still lose a character.
     *  Taking the first collision instead can keep trimming a pair that is
     *  already at the floor while a worse pair stays overlapped. */
    const worstShortenableCollision = (boxes: ChipLayout[]): number | null => {
      let target: number | null = null;
      let worst = 0;
      for (let i = 0; i < boxes.length; i += 1) {
        for (let j = i + 1; j < boxes.length; j += 1) {
          const a = boxes[i];
          const b = boxes[j];
          const overlapX = (a.width + b.width) / 2 + CHIP_GAP - Math.abs(a.x - b.x);
          const overlapY = chipHeight + CHIP_GAP - Math.abs(a.y - b.y);
          if (overlapX <= 0 || overlapY <= 0) continue;
          const longer = items[a.index].chars.length >= items[b.index].chars.length ? a.index : b.index;
          if (items[longer].chars.length <= MIN_CHIP_CHARS) continue;
          const score = Math.min(overlapX, overlapY);
          if (score > worst) {
            worst = score;
            target = longer;
          }
        }
      }
      return target;
    };

    // Sub-pixel slack: the fit solve below stops once it is within half a pixel,
    // so an exact comparison would report a chip 0.2px past the edge as "out".
    const insideBox = (chip: ChipLayout) =>
      Math.abs(chip.x - center) + chip.width / 2 <= halfWidth - CHIP_EDGE_PAD + 0.5 &&
      Math.abs(chip.y - center) + chipHeight / 2 <= center - CHIP_EDGE_PAD + 0.5;

    /** Largest radius that keeps every chip rectangle inside the square.
     *  Chip offsets are linear in the radius, so this is an exact solve. */
    const radiusThatFits = (boxes: ChipLayout[]): number => {
      let limit = baseRadius;
      for (const chip of boxes) {
        const { angle } = items[chip.index];
        const cos = Math.abs(Math.cos(angle));
        const sin = Math.abs(Math.sin(angle));
        if (cos > 1e-6) {
          limit = Math.min(
            limit,
            (center - CHIP_EDGE_PAD - chip.width / 2) / cos - chipLead - chip.halfExtent,
          );
        }
        if (sin > 1e-6) {
          limit = Math.min(
            limit,
            (center - CHIP_EDGE_PAD - chipHeight / 2) / sin - chipLead - chip.halfExtent,
          );
        }
      }
      return limit;
    };

    const shorten = (target: number): boolean => {
      if (items[target].chars.length <= MIN_CHIP_CHARS) return false;
      items[target].chars.pop();
      return true;
    };

    let radiusNow = baseRadius;
    // A fixed plot may need to shorten every label. Each pass removes a
    // character or exits, so long capability names cannot exhaust a fixed cap.
    let remaining = stableRadius ? items.reduce((n, item) => n + item.chars.length, 1) : 96;
    while (remaining-- > 0) {
      const boxes = layout(radiusNow);
      // Resolve collisions before touching the radius: a collision never gets
      // better by shrinking the chart, only the labels can give way.
      const collision = worstShortenableCollision(boxes);
      if (collision !== null) {
        shorten(collision);
        continue;
      }
      const fittedRaw = stableRadius ? baseRadius : radiusThatFits(boxes);
      const fitted = Number.isFinite(fittedRaw)
        ? Math.max(minRadius, Math.min(baseRadius, fittedRaw))
        : baseRadius;
      if (Math.abs(fitted - radiusNow) > 0.5) {
        radiusNow = fitted;
        continue;
      }
      // Settled at the smallest allowed radius and something still hangs out of
      // the square: only cutting the label can help now. Try every offender,
      // not just the first — its neighbour may already be at the floor.
      let trimmed = false;
      for (const chip of boxes) {
        if (insideBox(chip)) continue;
        if (shorten(chip.index)) {
          trimmed = true;
          break;
        }
      }
      if (trimmed) continue;
      break;
    }

    return { radius: radiusNow, chips: layout(radiusNow) };
  }, [axes.length, labelSignature, box, center, halfWidth, chipFont, chipHeight, chipLead, stableRadius]);

  if (axes.length < 3) return null;

  const animatedAxes = axes.map((axis, index) => ({
    ...axis,
    score: animated[index] ?? 0,
  }));

  const polygonPoints = (values: number[]): string =>
    values
      .map((value, index) =>
        polar(index, axes.length, radius * fractionOf(value))
          .map((n) => (n + center).toFixed(1))
          .join(","),
      )
      .join(" ");

  const hoveredAxis = hovered === null ? null : axes[hovered];
  const hoveredLevel = hoveredAxis ? scoreLevel(hoveredAxis.score) : null;

  const hoveredPoint =
    hovered === null || !hoveredAxis
      ? null
      : polar(
          hovered,
          axes.length,
          radius * (axes[hovered].score === null ? 1 : fractionOf(animatedAxes[hovered].score)),
        );

  return (
    <div
      ref={ref}
      className="relative flex h-full w-full items-center justify-center"
    >
      <div className="relative" style={{ width: box, height: box }}>
        <svg
          width={box}
          height={box}
          role="img"
          aria-label={ariaLabel ?? t["growth.domainRadar.title"]}
          style={{ overflow: "visible", maxWidth: "100%", height: "auto" }}
          className="mx-auto block"
          onMouseMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const dx = event.clientX - rect.left - center;
            const dy = event.clientY - rect.top - center;
            const step = (2 * Math.PI) / axes.length;
            const raw = Math.round((Math.atan2(dy, dx) + Math.PI / 2) / step);
            setHovered(((raw % axes.length) + axes.length) % axes.length);
          }}
          onMouseLeave={() => setHovered(null)}
        >
          <defs>
            <linearGradient id={rainbowId} x1="0" y1="0" x2="1" y2="1">
              {SSS_RAINBOW_STOPS.map(([offset, color]) => (
                <stop key={offset} offset={offset} stopColor={color} />
              ))}
            </linearGradient>
          </defs>

          {/* The fixed-scale capability plot reserves a band before its labels. */}
          {stableRadius && radius >= 48 && (
            <g aria-hidden pointerEvents="none" transform={`translate(${center} ${center})`}
              fill="none" stroke="rgb(var(--c-strong))">
              <circle r={radius + 3} strokeOpacity={0.55} />
              <circle r={radius + 8} strokeOpacity={0.35} />
              {Array.from({ length: 48 }, (_, i) => (
                <line key={i} transform={`rotate(${i * 7.5})`}
                  y1={radius + (i % 4 ? 6 : 3)} y2={radius + 8}
                  strokeOpacity={i % 4 ? 0.45 : 0.85} />
              ))}
            </g>
          )}

          {Array.from({ length: ringCount }, (_, index) => (index + 1) / ringCount).map((fraction, index) => {
            const outer = index === ringCount - 1;
            return (
              <polygon
                key={`ring-${fraction}`}
                points={axes
                  .map((_, axisIndex) =>
                    polar(axisIndex, axes.length, radius * fraction)
                      .map((n) => (n + center).toFixed(1))
                      .join(","),
                  )
                  .join(" ")}
                fill="none"
                stroke={`rgb(var(--c-strong) / ${outer ? 0.8 : 0.55})`}
                strokeWidth={outer ? 1.4 : 1}
              />
            );
          })}

          {axes.map((axis, index) => {
            const [x, y] = polar(index, axes.length, radius);
            return (
              <line
                key={`axis-${axis.id}`}
                x1={center}
                y1={center}
                x2={center + x}
                y2={center + y}
                stroke={stableRadius && hovered === index ? color : AXIS_STROKE}
                strokeWidth={stableRadius && hovered === index ? 1.5 : 1}
              />
            );
          })}

          {chips.map((chip) => {
            const dirX = Math.cos(-Math.PI / 2 + (chip.index * 2 * Math.PI) / axes.length);
            const dirY = Math.sin(-Math.PI / 2 + (chip.index * 2 * Math.PI) / axes.length);
            const startX = center + radius * dirX;
            const startY = center + radius * dirY;
            const endX = chip.x - (chip.halfExtent + 2) * dirX;
            const endY = chip.y - (chip.halfExtent + 2) * dirY;
            return (
              <line
                key={`leader-${chip.id}`}
                x1={startX}
                y1={startY}
                x2={endX}
                y2={endY}
                stroke={LEADER_STROKE}
                strokeWidth={1.2}
              />
            );
          })}
          {/* Target sits underneath as a light backing: dashed outline, faint
              wash, so the gap between now and the goal reads at a glance. */}
          {hasTarget && (
            <polygon
              points={polygonPoints(animatedTargets)}
              fill={color}
              fillOpacity={0.07}
              stroke={color}
              strokeOpacity={0.55}
              strokeWidth={1.2}
              strokeDasharray="5 4"
              strokeLinejoin="round"
            />
          )}
          <polygon
            points={polygonPoints(animatedAxes.map((axis) => axis.score))}
            fill={color}
            fillOpacity={stableRadius ? 0.14 : 0.22}
            stroke={color}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />

          {stableRadius && axes.map((axis, index) => {
            const [x, y] = polar(index, axes.length, radius);
            return (
              <rect key={axis.id} x={-2} y={-2} width={4} height={4}
                transform={`translate(${center + x} ${center + y}) rotate(45)`}
                fill={hovered === index ? color : "rgb(var(--c-tertiary))"} />
            );
          })}
          {animatedAxes.map((axis, index) => {
            if (!axes[index].score) return null;
            const [x, y] = polar(index, axes.length, radius * fractionOf(axis.score));
            const grade = gradePalette(axes[index].score);
            if (!grade) return null;
            const active = hovered === index;
            const palette = stableRadius && !active && grade.grade !== "SSS"
              ? { ...grade, bar: color, name: chipColor ?? "var(--accent-text)" }
              : grade;
            const sovereign = palette.grade === "SSS";
            const dotStroke = sovereign ? `url(#${rainbowId})` : palette.name;
            return (
              <g key={`dot-${axis.id}`}>
                <circle cx={center + x} cy={center + y} r={12} fill="transparent" />
                  <>
                    <circle
                      cx={center + x}
                      cy={center + y}
                      r={active ? 10 : 8.5}
                      fill={palette.bar}
                      fillOpacity={active ? 0.22 : 0.12}
                    />
                    <circle
                      cx={center + x}
                      cy={center + y}
                      r={active ? 5.2 : 4}
                      fill={palette.bar}
                      stroke={dotStroke}
                      strokeWidth={1.2}
                      className={onAxisClick ? "cursor-pointer" : "cursor-default"}
                      onClick={() => onAxisClick?.(axis.id)}
                    />
                    <circle
                      cx={center + x}
                      cy={center + y}
                      r={active ? 7.4 : 6.2}
                      fill="none"
                      stroke={dotStroke}
                      strokeOpacity={active ? 0.7 : 0.42}
                      strokeWidth={1}
                    />
                  </>
                {sovereign && (
                  <circle
                    cx={center + x}
                    cy={center + y}
                    r={1.5}
                    fill={SSS_LETTER}
                    opacity={0.9}
                  />
                )}
                <text
                  x={center + x}
                  y={center + y - 10}
                  textAnchor="middle"
                  fill={sovereign ? SSS_LETTER : palette.name}
                  stroke={sovereign ? "none" : "rgb(var(--c-surface))"}
                  strokeWidth={sovereign ? 0 : 2.4}
                  paintOrder="stroke"
                  style={{
                    fontSize: Math.max(9, chipFont - 1),
                    fontFamily: GRADE_MARK_FONT_FAMILY,
                    fontWeight: GRADE_MARK_FONT_WEIGHT,
                    letterSpacing: GRADE_MARK_TRACKING,
                    filter: sovereign
                      ? `drop-shadow(0 0 1.5px light-dark(${SSS_FILL}dd, ${SSS_LETTER}cc)) drop-shadow(0 0 4px light-dark(${SSS_FILL}77, ${SSS_LETTER}55))`
                      : undefined,
                  }}
                >
                  {palette.grade}
                </text>
              </g>
            );
          })}
        </svg>

        {chips.map((chip) => {
          const axis = axes[chip.index];
          const axisColor = axis?.color ?? chipColor;
          return (
            <span
              key={`chip-${chip.id}`}
              onMouseEnter={() => setHovered(chip.index)}
              onMouseLeave={() => setHovered(null)}
              className="absolute flex w-max -translate-x-1/2 -translate-y-1/2 cursor-default"
              style={{
                left: `${(chip.x / box) * 100}%`,
                top: `${(chip.y / box) * 100}%`,
                opacity:
                  hovered === chip.index
                    ? 1
                    : hovered === null
                      ? 1
                      : 0.55,
              }}
            >
              <GrowthDomainBadge
                color={stableRadius && hovered !== chip.index ? undefined : axisColor}
                elevated={hovered === chip.index}
                style={{ fontSize: chipFont, maxWidth: chip.width }}
              >
                {chip.text}
              </GrowthDomainBadge>
            </span>
          );
        })}

        {hoveredAxis && hoveredPoint && (
          <div
            data-glass-surface
            className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-control border border-strong/60 bg-surface px-2 py-1 text-caption shadow-popover"
            style={{
              left: `${((center + hoveredPoint[0]) / box) * 100}%`,
              top: `${((center + hoveredPoint[1]) / box) * 100}%`,
              transform: "translate(-50%, -130%)",
            }}
          >
            <span className="max-w-[180px] truncate text-primary">{hoveredAxis.label}</span>
            {hoveredLevel !== null && (
              <span className="ml-1.5">
                <GrowthGradeMark level={hoveredLevel} size="sm" />
              </span>
            )}
            {hoveredAxis.targetScore != null && (
              <span className="ml-1.5 text-faint">
                {t["growth.target"]}{" "}
                <GrowthGradeMark level={scoreLevel(hoveredAxis.targetScore) ?? 1} size="sm" />
              </span>
            )}
            <span className="ml-1.5 tabular-nums text-secondary">
              {hoveredAxis.score === null
                ? t["growth.radar.noData"]
                : Math.round(hoveredAxis.score)}
            </span>
            {hoveredAxis.count !== undefined && (
              <span className="ml-1.5 text-faint">
                {hoveredAxis.count} {t["growth.unit.items"]}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
