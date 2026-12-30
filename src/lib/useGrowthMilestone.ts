import { AnimatedValuesActive } from "./useAnimatedValues";
import { useContext, useLayoutEffect, useRef } from "react";
import { animateMotion, motionDurationMs, motionEasing, prefersReducedMotion } from "./motion";

/** Compare committed data for the same entity. Browsing history never celebrates. */
export function useGrowthMilestone(id: number | undefined, level: number, settled = false) {
  const active = useContext(AnimatedValuesActive);
  const badge = useRef<HTMLSpanElement>(null);
  const previous = useRef({ id, level, settled });
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { id, level, settled };
    const element = badge.current;
    const closed = settled && !before.settled;
    if (!closed && level <= before.level) return;
    if (id === undefined || id !== before.id || !element || prefersReducedMotion()) return;
    if (!active || document.hidden || document.documentElement.dataset.vtDir ||
        element.closest("[inert]") || !element.checkVisibility({ visibilityProperty: true })) return;
    // A promotion lifts the carving before it lands. A settlement starts
    // at the top of that stroke and presses straight into the recess.
    const { decoration } = document.documentElement.dataset;
    const lift = decoration === "soft" ? 2 : 4;
    const frames: Keyframe[] = decoration === "off"
      ? [{ opacity: .65 }, { opacity: 1 }]
      : [
          ...(closed ? [] : [{ translate: "none", scale: 1, easing: motionEasing("out") }]),
          { translate: `0 -${lift}px`, scale: 1.04, offset: closed ? 0 : .34, easing: motionEasing("in") },
          { translate: "0 1px", scale: .98, offset: closed ? .42 : .66, easing: motionEasing("out") },
          { translate: "none", scale: 1 },
        ];
    const animation = animateMotion(element, frames, { duration: motionDurationMs("emphasis") });
    return () => animation.cancel();
  }, [id, level, settled, active]);
  return badge;
}
