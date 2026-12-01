import { LEVEL_GRADES, levelGrade, levelIndex } from "../../lib/growth";
import {
  SOVEREIGN_LETTER,
  SOVEREIGN_RAINBOW_LINEAR,
  gradeColor,
} from "../../lib/colors";
import {
  GRADE_MARK_FONT_FAMILY,
  GRADE_MARK_FONT_WEIGHT,
  GRADE_MARK_TRACKING,
} from "./GrowthGradeMark";

interface Props {
  /** 1..6 */
  level: number;
  /** Target level; its segment gets an inset ring. */
  targetLevel?: number | null;
  /** Show the C / SSS endpoints; use in roomy card headers, not list rows. */
  showScale?: boolean;
  /** Row default (112px) or the roomier detail-header ladder (240px). */
  size?: "sm" | "lg";
  /** Draw a neutral rail behind the segments on tinted / hero surfaces. */
  track?: boolean;
}

/**
 * Six-step rank ladder with rounded, slanted segments. Past ranks keep their
 * own colour, the current rank glows, and the target rank gets an inset ring.
 */
export default function GrowthLevelBar({
  level,
  targetLevel = null,
  showScale = false,
  size = "sm",
  track = false,
}: Props) {
  const activeIndex = levelIndex(level);
  const targetIndex = targetLevel === null ? null : levelIndex(targetLevel);
  const grade = levelGrade(level);
  const widthClass = size === "lg" ? "w-60" : "w-28";
  const heightClass = size === "lg" ? "h-4" : "h-3";
  // The skew makes each segment overhang its flex box by height * tan(18°).
  const padClass = size === "lg" ? "px-1.5" : "px-1";
  // Inside a track the rail and the bars share the same skew, so the track's
  // own p-1 is the exact visual gutter on every side. Extra horizontal padding
  // would make the left/right gutter wider than the top/bottom one.
  const segmentsPadClass = track ? "" : padClass;
  // Endpoint labels sit on the same 4px edge as the track's content box.
  const scalePadClass = track ? "px-1" : padClass;

  const segments = (
    <span
      className={`relative flex ${heightClass} w-full items-center gap-[2px] ${segmentsPadClass}`}
    >
      {LEVEL_GRADES.map((segmentGrade, index) => {
        const palette = gradeColor(segmentGrade);
        const passed = index < activeIndex;
        const active = index === activeIndex;
        const sovereign = segmentGrade === "SSS" && (active || passed);
        return (
          <span
            key={segmentGrade}
            className="relative min-w-0 flex-1"
            style={
              !sovereign && (active || passed)
                ? {
                    filter: `drop-shadow(0 0 ${active ? 4 : 2}px ${palette.bar}${
                      active ? "88" : "44"
                    })`,
                  }
                : undefined
            }
          >
            {sovereign ? (
              <span
                className={`block ${heightClass} w-full rounded-chip`}
                style={{
                  transform: "skewX(-18deg)",
                  backgroundImage: SOVEREIGN_RAINBOW_LINEAR,
                  filter: `drop-shadow(0 0 3px ${SOVEREIGN_LETTER}cc)`,
                  boxShadow:
                    targetIndex === index
                      ? `inset 0 0 0 1px ${SOVEREIGN_LETTER}`
                      : undefined,
                }}
              />
            ) : (
              <span
                className={`block ${heightClass} w-full rounded-chip`}
                style={{
                  transform: "skewX(-18deg)",
                  backgroundColor: active || passed ? palette.bar : "rgb(var(--c-elevated))",
                  opacity: active ? 1 : passed ? 0.58 : 0.8,
                  // Lift the current rank above the passed ones without
                  // introducing a second colour into the palette.
                  filter: active ? "brightness(1.22) saturate(1.08)" : undefined,
                  boxShadow:
                    targetIndex === index
                      ? `inset 0 0 0 1px ${palette.name}`
                      : undefined,
                }}
              />
            )}
          </span>
        );
      })}
    </span>
  );

  return (
    <span
      className={`flex ${widthClass} max-w-full flex-col gap-0.5`}
      aria-label={grade}
    >
      {track ? (
        <span className="relative block w-full p-1">
          <span
            aria-hidden
            className="absolute inset-0 rounded-chip bg-tint/[0.08] ring-1 ring-inset ring-strong/30"
            style={{ transform: "skewX(-18deg)" }}
          />
          <span className="relative block">{segments}</span>
        </span>
      ) : (
        segments
      )}
      {showScale && (
        <span
          className={`flex justify-between text-meta leading-none text-faint ${scalePadClass}`}
        >
          <span
            style={{
              fontFamily: GRADE_MARK_FONT_FAMILY,
              fontWeight: GRADE_MARK_FONT_WEIGHT,
              letterSpacing: GRADE_MARK_TRACKING,
            }}
          >
            {LEVEL_GRADES[0]}
          </span>
          <span
            style={{
              fontFamily: GRADE_MARK_FONT_FAMILY,
              fontWeight: GRADE_MARK_FONT_WEIGHT,
              letterSpacing: GRADE_MARK_TRACKING,
            }}
          >
            {LEVEL_GRADES[LEVEL_GRADES.length - 1]}
          </span>
        </span>
      )}
    </span>
  );
}
