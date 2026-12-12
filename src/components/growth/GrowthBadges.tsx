import type { CSSProperties } from "react";
import { CheckCircle2, Flag, MinusCircle, XCircle } from "lucide-react";
import type {
  GrowthChallengeStatus,
  GrowthHalfLife,
  GrowthPortability,
  GrowthStatus,
} from "../../shared/models";
import { useT } from "../../i18n";
import Badge from "../Badge";
import GlowBadge, { type GlowBadgePalette } from "../GlowBadge";
import { GRADE_MARK_FONT_FAMILY } from "./GrowthGradeMark";

/**
 * Season ordinal (`S1`) badge; Orbitron matches the rank titles. The palette
 * carries the rank colour, falling back to the theme accent when it is unknown.
 */
export function SeasonCodeBadge({
  code,
  palette,
}: {
  code: string;
  palette?: GlowBadgePalette;
}) {
  return (
    <GlowBadge tone="accent" palette={palette} className="shrink-0">
      <span className="font-semibold" style={{ fontFamily: GRADE_MARK_FONT_FAMILY }}>
        {code}
      </span>
    </GlowBadge>
  );
}

/** One status glyph for challenge rows, season cards and detail headers. */
export function ChallengeStatusIcon({ value }: { value: GrowthChallengeStatus }) {
  return value === "passed" ? (
    <CheckCircle2 size={14} className="text-success" />
  ) : value === "failed" ? (
    <XCircle size={14} className="text-danger" />
  ) : value === "abandoned" ? (
    <MinusCircle size={14} className="text-faint" />
  ) : (
    <Flag size={14} className="text-[var(--accent-text)]" />
  );
}

/**
 * Shape carries the category, colour carries the state. Half-life and
 * portability are properties, not good/bad, so they never use accent/danger.
 */
export function HalfLifeBadge({ value }: { value: GrowthHalfLife }) {
  const { t } = useT();
  const mark = value === "long" ? "◆" : value === "mid" ? "◇" : "○";
  const label =
    value === "long"
      ? t["growth.halfLife.long"]
      : value === "mid"
        ? t["growth.halfLife.mid"]
        : t["growth.halfLife.short"];
  return (
    <Badge variant="outline" title={t["growth.halfLife"]} aria-label={label}>
      {mark} {label}
    </Badge>
  );
}

export function PortabilityBadge({ value }: { value: GrowthPortability }) {
  const { t } = useT();
  const mark = value === "high" ? "▲" : "▽";
  const label = value === "high" ? t["growth.portability.high"] : t["growth.portability.low"];
  return (
    <Badge variant="outline" title={t["growth.portability"]} aria-label={label}>
      {mark} {label}
    </Badge>
  );
}

export function StatusBadge({ value }: { value: GrowthStatus }) {
  const { t } = useT();
  const label =
    value === "active"
      ? t["growth.status.active"]
      : value === "observe"
        ? t["growth.status.observe"]
        : t["growth.status.archived"];
  const tone: CSSProperties =
    value === "archived"
      ? {
          borderStyle: "dashed",
          borderColor: "rgb(var(--c-strong) / 0.3)",
          color: "rgb(var(--c-faint))",
        }
      : value === "observe"
        ? {
            borderStyle: "dashed",
            borderColor: "rgb(var(--c-strong) / 0.4)",
            color: "rgb(var(--c-muted))",
          }
        : { borderColor: "var(--accent-border)", color: "var(--accent-text)" };
  return (
    <Badge variant="outline" style={tone}>
      {label}
    </Badge>
  );
}
