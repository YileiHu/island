import { useEffect, useRef, useState } from "react";

const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/**
 * Interpolates a numeric vector towards `target` with requestAnimationFrame and
 * an ease-out curve. Kept dependency-free on purpose: the module only needs a
 * handful of small vector animations (radar shape, bars), and importing the d3
 * packages that happen to be installed would rely on transitive dependencies.
 *
 * The first mount animates from zero, so a chart grows into place. Later target
 * changes continue from the current frame instead of snapping; pass a changing
 * `replayKey` to restart the grow-from-zero animation (e.g. a year switch).
 */
export function useAnimatedValues(
  target: number[],
  duration = 420,
  replayKey?: string | number,
): number[] {
  const reduced = prefersReducedMotion();
  const [values, setValues] = useState<number[]>(() =>
    reduced ? [...target] : target.map(() => 0),
  );
  const latestRef = useRef(values);
  latestRef.current = values;
  // A replay key change is rendered as zero immediately, before the effect
  // runs, so the previous year's shape never flashes for a frame.
  const [seenReplayKey, setSeenReplayKey] = useState(replayKey);
  const replaying = seenReplayKey !== replayKey;
  // Captures the target values so the effect only re-runs on an actual change.
  const key = target.join(",");

  useEffect(() => {
    const zeros = target.map(() => 0);
    if (replaying) {
      setSeenReplayKey(replayKey);
      latestRef.current = zeros;
      setValues(zeros);
    }
    const effective = prefersReducedMotion() ? 0 : duration;
    const from = replaying
      ? zeros
      : latestRef.current.length === target.length
        ? latestRef.current
        : zeros;
    const startedAt = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const progress = effective === 0 ? 1 : Math.min(1, (now - startedAt) / effective);
      const eased = easeOutCubic(progress);
      setValues(
        target.map((value, index) => {
          const start = from[index] ?? value;
          return start + (value - start) * eased;
        }),
      );
      if (progress < 1) frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // `key` already encodes the target vector.
  }, [key, duration, replayKey]);

  if (reduced) return target;
  return replaying ? target.map(() => 0) : values;
}
