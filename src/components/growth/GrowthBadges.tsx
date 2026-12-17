import { Clock, CheckCircle2, Flag, MinusCircle, XCircle } from "lucide-react";
import type {
  GrowthChallengeStatus,
} from "../../shared/models";

/** One status glyph for challenge rows, season cards and detail headers. */
export function ChallengeStatusIcon({ value }: { value: GrowthChallengeStatus }) {
  return value === "passed" ? (
    <CheckCircle2 size={14} className="text-success" />
  ) : value === "failed" ? (
    <XCircle size={14} className="text-danger" />
  ) : value === "expired" ? (
    <Clock size={14} className="text-muted" />
  ) : value === "abandoned" ? (
    <MinusCircle size={14} className="text-faint" />
  ) : (
    <Flag size={14} className="text-[var(--accent-text)]" />
  );
}
