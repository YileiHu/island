import { useEffect, useState } from "react";

const stages = [[150, "wave"], [500, "label"], [3000, "preparing"], [8000, "waiting"]] as const;
type Phase = "blank" | typeof stages[number][1];

export function useTidePhase(active = true) {
  const [phase, setPhase] = useState<Phase>("blank");
  useEffect(() => {
    setPhase("blank");
    if (!active) return;
    const timers = stages.map(([delay, next]) => window.setTimeout(() => setPhase(next), delay));
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [active]);
  return phase;
}
