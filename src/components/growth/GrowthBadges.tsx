import { CheckCircle2, Flag, MinusCircle, XCircle } from "lucide-react";
import type {
  GrowthChallengeStatus,
} from "../../shared/models";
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
    <GlowBadge tone="accent" palette={palette} className="shrink-0 drop-shadow-[var(--raised-shadow)]">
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
