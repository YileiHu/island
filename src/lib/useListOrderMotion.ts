import { useLayoutEffect, useRef, type RefObject } from "react";
import { animateMotion, motionDurationMs, motionEasing } from "./motion";

/** Virtual rows own their transforms. Fade the viewport only when the same
 * unique keys change order in the same collection and search scope. */
export function useListOrderMotion(
  ref: RefObject<HTMLElement | null>,
  scope: string,
  keys: readonly (string | number)[],
) {
  const previous = useRef({ scope, keys });
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { scope, keys };
    if (before.scope !== scope || before.keys === keys || keys.length < 2 ||
        before.keys.length !== keys.length || keys.every((key, i) => key === before.keys[i])) return;
    const viewport = ref.current;
    if (!viewport || document.hidden || document.documentElement.dataset.vtDir ||
        viewport.closest("[inert]") || !viewport.checkVisibility({ visibilityProperty: true })) return;
    const duration = motionDurationMs("fast");
    if (!duration) return;
    const oldKeys = new Set(before.keys);
    if (!keys.every(key => oldKeys.has(key))) return;
    const animation = animateMotion(viewport, [{ opacity: 0.65 }, { opacity: 1 }],
      { duration, easing: motionEasing("out") });
    return () => animation.cancel();
  }, [ref, scope, keys]);
}
