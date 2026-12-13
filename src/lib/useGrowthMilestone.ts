import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./motion";

/** Compare committed data for the same entity. Browsing history never celebrates. */
export function useGrowthMilestone(id: number | undefined, level: number, settled = false) {
  const badge = useRef<HTMLSpanElement>(null);
  const previous = useRef({ id, level, settled });
  useEffect(() => {
    const before = previous.current;
    previous.current = { id, level, settled };
    const element = badge.current;
    if (id === undefined || id !== before.id || !element || prefersReducedMotion()) return;
    const closed = settled && !before.settled;
    if (!closed && level <= before.level) return;
    const animation = element.animate(
      closed
        ? [
            { transform: "scale(1.03)", filter: "brightness(1.12)" },
            { transform: "scale(.98)", offset: .55 },
            { transform: "scale(1)", filter: "brightness(1)" },
          ]
        : [
            { transform: "scale(1)", filter: "brightness(1)" },
            { transform: "translateY(-2px) scale(1.055)", filter: "brightness(1.32)", offset: .36 },
            { transform: "scale(1)", filter: "brightness(1)" },
          ],
      { duration: closed ? 680 : 780, easing: "ease-in-out" },
    );
    return () => animation.cancel();
  }, [id, level, settled]);
  return badge;
}
