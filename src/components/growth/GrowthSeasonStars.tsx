import { Sparkle } from "lucide-react";

/** Sparkles drawn before the rest collapse into a `+N` count. */
const MAX_SPARKLES = 5;

/**
 * Prestige stars for a season that reached the last rank: one four-pointed
 * sparkle per star, filled in the rank colour. Past five they collapse into
 * `+N` so the row never grows wider than the badge above it.
 */
export default function GrowthSeasonStars({
  star,
  color,
  size = 15,
  showNext = false,
  className = "",
}: {
  star: number;
  /** Filled-sparkle colour — the rank palette's readable foreground. */
  color: string;
  size?: number;
  /** Draw one hollow sparkle as the next target (season hero only). */
  showNext?: boolean;
  className?: string;
}) {
  if (star <= 0) return null;
  const shown = Math.min(star, MAX_SPARKLES);
  const overflow = star - shown;
  const slots = shown + (showNext && overflow === 0 ? 1 : 0);
  return (
    <span className={`flex items-center gap-1 ${className}`.trim()} aria-hidden>
      {Array.from({ length: slots }, (_, index) => {
        const earned = index < shown;
        return (
          <Sparkle
            key={index}
            size={size}
            strokeWidth={1.5}
            className={earned ? undefined : "text-faint"}
            style={earned ? { color } : undefined}
            fill={earned ? "currentColor" : "none"}
          />
        );
      })}
      {overflow > 0 && (
        <span className="text-caption tabular-nums text-tertiary">+{overflow}</span>
      )}
    </span>
  );
}
