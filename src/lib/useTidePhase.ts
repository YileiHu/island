import { useLayoutEffect, useState } from "react";

const stages = [[150, "wave"], [500, "label"], [3000, "preparing"], [8000, "waiting"]] as const;
type Phase = "blank" | typeof stages[number][1];

export function useTidePhase(active = true, firstOnly = false) {
  const [phase, setPhase] = useState<Phase>("blank");
  useLayoutEffect(() => {
    setPhase("blank");
    if (!active) return;
    const steps = firstOnly ? stages.slice(0, 1) : stages;
    const timers = steps.map(([delay, next]) => window.setTimeout(() => setPhase(next), delay));
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [active, firstOnly]);
  return active ? phase : "blank";
}

/** Keep the first loading threshold identical for skeletons and TideLoader. */
export function useDelayedLoading(active: boolean) {
  return useTidePhase(active, true) !== "blank";
}
