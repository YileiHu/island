import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";
import { motionDurationMs } from "./motion";

/** Mounted background panes accept new data without replaying it on return. */
export const AnimatedValuesActive = createContext(true);

interface Options {
  replayKey?: string | number;
  initial?: "zero" | "target";
}

/** Interpolate all related values on the same frame. Change replayKey when
 * axes change identity. Counters start at the current value, not at zero. */
export function useAnimatedValues(
  target: number[],
  { replayKey, initial = "zero" }: Options = {},
): number[] {
  const active = useContext(AnimatedValuesActive);
  const reduced = useReducedMotion();
  const immediate = !active || reduced;
  const [values, setValues] = useState<number[]>(() =>
    immediate || initial === "target" ? target : target.map(() => 0),
  );
  const latest = useRef(values);
  const [seenKey, setSeenKey] = useState(replayKey);
  const replaying = seenKey !== replayKey || values.length !== target.length;
  // A chart may skip its first entrance and still replay an explicit year change.
  const resetToTarget = initial === "target" && replayKey === undefined;
  const key = target.join(",");

  useEffect(() => {
    const publish = (next: number[]) => {
      latest.current = next;
      setValues(next);
    };
    const from = replaying ? target.map(() => 0) : latest.current;
    if (replaying) setSeenKey(replayKey);
    if (immediate || document.hidden || document.documentElement.dataset.vtDir ||
        (replaying && resetToTarget)) {
      publish(target);
      return;
    }
    if (target.every((value, index) => value === from[index])) {
      if (replaying) publish(target);
      return;
    }
    const duration = motionDurationMs("emphasis");
    if (!duration) {
      publish(target);
      return;
    }
    if (replaying) publish(from);
    const start = performance.now();
    let frame = 0;
    const finish = () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", finish);
      publish(target);
    };
    const tick = (now: number) => {
      const progress = Math.max(0, (now - start) / duration);
      if (progress >= 1 || document.hidden) {
        finish();
        return;
      }
      const eased = 1 - (1 - progress) ** 3;
      publish(target.map((value, i) => from[i] + (value - from[i]) * eased));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    document.addEventListener("visibilitychange", finish);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", finish);
    };
    // key represents target contents, not the array allocated per render.
  }, [key, replayKey, immediate, initial]);

  if (immediate) return target;
  if (!replaying) return values;
  return initial === "target" ? target : target.map(() => 0);
}
