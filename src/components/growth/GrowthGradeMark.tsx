import { useT } from "../../i18n";
import {
  SSS_FILL,
  SSS_LETTER,
  gradeColor,
  sssGradient,
} from "../../lib/colors";
import { levelGrade, levelIndex } from "../../lib/growth";
import Badge from "../Badge";
import GlowBadge from "../GlowBadge";
import { DISPLAY_TITLE_FONT_FAMILY, displayTitleStyle, displayTitleTierClass } from "../../lib/displayTitle";
import { LEVEL_NAME_KEYS } from "./labels";

/** Shared typography for the level letters. */
export const GRADE_MARK_FONT_FAMILY = DISPLAY_TITLE_FONT_FAMILY;
export const GRADE_MARK_FONT_WEIGHT = 700;
export const GRADE_MARK_TRACKING = "0.02em";

/** Higher grades glow stronger; C is a quiet tint, SSS is the strongest. */
const GRADE_GLOW = [0.16, 0.27, 0.38, 0.5, 0.64, 0.8] as const;

function gradeGlowIntensity(level: number): number {
  return GRADE_GLOW[levelIndex(level)];
}

// Supporting text mutes the solid grades. SSS keeps its gradient fill.
export const quietGrade = "text-secondary [&>span]:!text-inherit [&>span]:![text-shadow:none]";

type GradeMarkVariant = "text" | "chip" | "hero";
type GradeMarkSize = "sm" | "md";

interface Props {
  /** 1..6; the displayed letter is derived with `levelGrade`. */
  level: number;
  variant?: GradeMarkVariant;
  /** Text size only; hero is fixed at 64px. */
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

const rainbowBrush = sssGradient("brush").image;
const rainbowText = sssGradient("text").image;
const rainbowHero = sssGradient("hero").image;

/**
 * One grade letter, three forms:
 * - `text`    — naked letter for inline copy / legends;
 * - `chip`    — the shared h-5 `GlowBadge` (SSS uses a rainbow brush);
 * - `hero`    — 64px naked letter for the capability detail header.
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

  if (variant === "chip") {
    if (grade === "SSS") {
      return (
        <Badge
          className={`shrink-0 ${className}`}
          style={{
            color: SSS_FILL,
            backgroundColor: SSS_LETTER,
            backgroundImage: rainbowBrush,
          }}
          title={label}
          aria-label={label}
        >
          <span style={{ fontFamily: GRADE_MARK_FONT_FAMILY, fontWeight: GRADE_MARK_FONT_WEIGHT, letterSpacing: GRADE_MARK_TRACKING }}>
            {grade}
          </span>
          {showName && <span className="font-normal">{name}</span>}
        </Badge>
      );
    }

    return (
      <GlowBadge
        palette={palette}
        intensity={gradeGlowIntensity(level)}
        title={label}
        className={className}
      >
        <span style={gradeStyle}>{grade}</span>
        {showName && <span className="ml-1 font-normal">{name}</span>}
      </GlowBadge>
    );
  }

  const hero = variant === "hero";
  const sovereign = grade === "SSS";
  const markStyle = sovereign
    ? { ...gradeStyle, backgroundImage: hero ? rainbowHero : rainbowText }
    : hero ? { ...gradeStyle, ...displayTitleStyle(palette.bar, "xl") } : gradeStyle;
  return (
    <span
      className={`inline-flex items-baseline gap-2 leading-none ${className}`}
      data-tooltip={title}
      aria-label={showName && !sovereign ? undefined : label}
    >
      <span
        className={`${hero ? displayTitleTierClass("xl") : TEXT_SIZE[size]} ${
          sovereign ? "bg-clip-text [-webkit-text-fill-color:transparent] forced-colors:[-webkit-text-fill-color:currentColor]" : ""
        }`}
        style={markStyle}
      >
        {grade}
      </span>
      {showName && (
        <span
          className={`${hero ? "text-section" : NAME_SIZE[size]} font-normal text-secondary`}
        >
          {name}
        </span>
      )}
    </span>
  );
}
