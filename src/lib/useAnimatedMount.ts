import { useLayoutEffect, useState } from "react";
import { motionDurationMs, prefersReducedMotion, subscribeMotion, type MotionDurationToken } from "./motion";

// Keeps a component mounted briefly after `open` flips to false so an exit
// animation can play. Returns { mounted, exiting } — render when mounted,
// swap to the exit class when exiting.
//
// The default matches .motion-exit and .motion-exit-pop. Collapse uses
// the base token to match its grid transition. Reduced motion unmounts immediately instead of waiting out a
// collapsed animation.
export function useAnimatedMount(open: boolean, exitDuration: MotionDurationToken = "press") {
  const [state, setState] = useState<"closed" | "open" | "exiting">(open ? "open" : "closed");
  useLayoutEffect(() => {
    if (open) setState("open");
    else if (state === "open") setState(prefersReducedMotion() ? "closed" : "exiting");
  }, [open, state]);

  // Subscribe only while leaving. Reopening or changing the preference
  // must not leave a stale timer that can close the next session.
  useLayoutEffect(() => {
    if (open || state !== "exiting") return;
    const exitMs = motionDurationMs(exitDuration);
    if (exitMs <= 0) {
      setState("closed");
      return;
    }
    const timer = setTimeout(() => setState("closed"), exitMs);
    const unsubscribe = subscribeMotion(() => {
      if (prefersReducedMotion()) setState("closed");
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [open, state, exitDuration]);

  return { mounted: state !== "closed", exiting: !open && state !== "closed" };
}
