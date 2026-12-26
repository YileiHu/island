/** motionBoot resolves app overrides and live system changes before paint. */
export function prefersReducedMotion(): boolean {
  if (typeof document !== "undefined" && document.documentElement.dataset.motion) {
    return document.documentElement.dataset.motion === "reduce";
  }
  return typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? "instant" : "smooth";
}

export type MotionDurationToken = "press" | "fast" | "base" | "slow" | "emphasis";
export type MotionEasingToken = "out" | "in" | "in-out" | "spring";

/**
 * Resolve a duration token from CSS so JS-driven timing and CSS animations
 * read the same value. Returns 0 when unavailable (callers skip the wait).
 */
export function motionDurationMs(token: MotionDurationToken): number {
  if (typeof window === "undefined" || prefersReducedMotion()) return 0;
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue(`--dur-${token}`)
    .trim();
  const value = parseFloat(raw);
  if (!Number.isFinite(value)) return 0;
  return raw.endsWith("ms") ? value : value * 1000;
}

export function dismissSplash() {
  const splash = document.getElementById("startup");
  if (!splash || splash.hasAttribute("data-leaving")) return;
  const duration = motionDurationMs("base");
  if (!duration) {
    splash.remove();
    return;
  }
  splash.setAttribute("data-leaving", "");
  window.setTimeout(() => splash.remove(), duration);
}

/** Resolve an easing token for WAAPI options so JS and CSS share one curve. */
export function motionEasing(token: MotionEasingToken): string {
  if (typeof window === "undefined") return "ease-out";
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue(`--ease-${token}`)
    .trim();
  return raw || "ease-out";
}

export function subscribeMotion(listener: () => void) {
  window.addEventListener("island-motion-change", listener);
  return () => window.removeEventListener("island-motion-change", listener);
}

// These finite effects all return to their underlying layout. Cancel only
// Island's own effects, never a drag library's transforms or PDF rendering.
export function animateMotion(element: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
  const animation = element.animate(frames, options);
  const unsubscribe = subscribeMotion(() => {
    if (prefersReducedMotion()) animation.cancel();
  });
  void animation.finished.then(unsubscribe, unsubscribe);
  return animation;
}

/** Only the incoming content moves. Keep the parent toolbar and focus stable. */
export function animateViewEntrance(element: HTMLElement, x: number, y: number, fromOpacity = 0.5) {
  const duration = motionDurationMs("base");
  if (!duration || document.documentElement.dataset.vtDir || !element.getClientRects().length) return;
  const animation = animateMotion(element,
    [{ opacity: fromOpacity, transform: `translate(${x}px, ${y}px)` }, { opacity: 1, transform: "none" }],
    { duration, easing: motionEasing("out") },
  );
  return () => animation.cancel();
}
