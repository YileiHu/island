import { useT } from "../../i18n";
import {
  SSS_FILL,
  SSS_LETTER,
  SSS_RAINBOW_CONIC,
  SSS_TEXT_SHADOW,
  gradeColor,
} from "../../lib/colors";
import { levelGrade, levelIndex } from "../../lib/growth";
import GlowBadge from "../GlowBadge";
import { displayTitleStyle, displayTitleTierClass } from "./displayTitle";
import { LEVEL_NAME_KEYS } from "./labels";

/**
 * Shared typography for the level letters. The radar draws its grades as SVG
 * <text>, so it cannot render this component; import these tokens there so
 * the letters keep the same weight and rhythm.
 */
export const GRADE_MARK_FONT_FAMILY =
  '"Grade Display", "Orbitron", "Arial Black", "Segoe UI Black", sans-serif';
export const GRADE_MARK_FONT_WEIGHT = 900;
export const GRADE_MARK_TRACKING = "0.04em";

/** Higher grades glow stronger; C is a quiet tint, SSS is the strongest. */
const GRADE_GLOW = [0.16, 0.27, 0.38, 0.5, 0.64, 0.8] as const;

export function gradeGlowIntensity(level: number): number {
  return GRADE_GLOW[levelIndex(level)];
}

type GradeMarkVariant = "text" | "chip" | "display" | "hero";
type GradeMarkSize = "sm" | "md";

interface Props {
  /** 1..6; the displayed letter is derived with `levelGrade`. */
  level: number;
  variant?: GradeMarkVariant;
  /** Text size only; display is fixed at 20px and hero at 64px. */
  size?: GradeMarkSize;
  /** Append the localized level name (e.g. "A 胜任"). */
  showName?: boolean;
  /** Native tooltip / context such as "难度". */
  title?: string;
  className?: string;
}

const TEXT_SIZE: Record<GradeMarkSize, string> = {
  sm: "text-caption",
  md: "text-body",
};

const NAME_SIZE: Record<GradeMarkSize, string> = {
  sm: "text-caption",
  md: "text-body",
};

/**
 * One grade letter, three forms:
 * - `text`    — naked letter for inline copy / legends;
 * - `chip`    — the shared h-5 `GlowBadge` (SSS uses a black + rainbow chip);
 * - `display` — 20px naked letter for detail headers;
 * - `hero`    — 64px naked letter for the capability detail header.
 *
 * SSS uses white glow in the naked forms; its chip keeps the black + rainbow
 * treatment so 10px text stays readable.
 */
export default function GrowthGradeMark({
  level,
  variant = "text",
  size = "sm",
  showName = false,
  title,
  className = "",
}: Props) {
  const { t } = useT();
  const index = levelIndex(level);
  const grade = levelGrade(level);
  const palette = gradeColor(grade);
  const name = t[LEVEL_NAME_KEYS[index]];
  const label = [title, grade, name].filter(Boolean).join(" ");
  const gradeStyle = {
    color: palette.name,
    fontFamily: GRADE_MARK_FONT_FAMILY,
    fontWeight: GRADE_MARK_FONT_WEIGHT,
    letterSpacing: GRADE_MARK_TRACKING,
  };
  const sovereignStyle = {
    color: SSS_LETTER,
    fontFamily: GRADE_MARK_FONT_FAMILY,
    fontWeight: GRADE_MARK_FONT_WEIGHT,
    letterSpacing: GRADE_MARK_TRACKING,
    // Light mode uses a black halo around the white glyph; dark mode uses the
    // white glow. No text stroke.
    textShadow: SSS_TEXT_SHADOW,
  };

  if (grade === "SSS") {
    if (variant === "chip") {
      return (
        <span
          className={`inline-flex h-5 flex-shrink-0 rounded-chip ${className}`}
          style={{ backgroundImage: SSS_RAINBOW_CONIC, padding: 1.5 }}
          title={label}
          aria-label={label}
        >
          <span
            className="inline-flex h-full items-center justify-center rounded-chip px-1.5 text-meta font-medium leading-none"
            style={{ backgroundColor: SSS_FILL, color: SSS_LETTER }}
          >
            <span
              style={{
                fontFamily: GRADE_MARK_FONT_FAMILY,
                fontWeight: GRADE_MARK_FONT_WEIGHT,
                letterSpacing: GRADE_MARK_TRACKING,
              }}
            >
              {grade}
            </span>
            {showName && <span className="ml-1 font-normal">{name}</span>}
          </span>
        </span>
      );
    }

    const display = variant === "display";
    const hero = variant === "hero";
    // The hero letter joins the display-title unit (XL tier: font + glow);
    // smaller naked forms keep their tight mode-aware halo.
    const sovereignMarkStyle = hero
      ? { color: SSS_LETTER, ...displayTitleStyle(SSS_LETTER, "xl") }
      : sovereignStyle;
    return (
      <span
        className={`inline-flex items-baseline gap-2 leading-none ${className}`}
        title={title}
        aria-label={label}
      >
        <span
          className={hero ? displayTitleTierClass("xl") : display ? "text-[20px]" : TEXT_SIZE[size]}
          style={sovereignMarkStyle}
        >
          {grade}
        </span>
        {showName && (
          <span
            className={`${hero || display ? "text-section" : NAME_SIZE[size]} font-normal text-secondary`}
          >
            {name}
          </span>
        )}
      </span>
    );
  }

  if (variant === "chip") {
    return (
      <GlowBadge
        palette={palette}
        intensity={gradeGlowIntensity(level)}
        borderWidth={1.5}
        title={label}
        className={className}
      >
        <span style={gradeStyle}>{grade}</span>
        {showName && <span className="ml-1 font-normal">{name}</span>}
      </GlowBadge>
    );
  }

  const display = variant === "display";
  const hero = variant === "hero";
  const accessibleLabel = showName ? undefined : label;
  // Hero joins the display-title unit (XL tier: font + glow); the small text
  // and display forms stay flat.
  const markStyle = hero
    ? { color: palette.name, ...displayTitleStyle(palette.bar, "xl") }
    : gradeStyle;
  return (
    <span
      className={`inline-flex items-baseline gap-2 leading-none ${className}`}
      title={title}
      aria-label={accessibleLabel}
    >
      <span
        className={hero ? displayTitleTierClass("xl") : display ? "text-[20px]" : TEXT_SIZE[size]}
        style={markStyle}
      >
        {grade}
      </span>
      {showName && (
        <span
          className={`${hero || display ? "text-section" : NAME_SIZE[size]} font-normal text-secondary`}
        >
          {name}
        </span>
      )}
    </span>
  );
}
