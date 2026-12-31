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
  if (document.hidden || prefersReducedMotion()) {
    splash.remove();
    return;
  }
  splash.setAttribute("data-leaving", "");
  splash.setAttribute("aria-hidden", "true");
  // The first workspace paint may postpone the start of the transition.
  // Wait only for the outer fade, never for the looping illustration.
  const fade = splash.getAnimations().find(a => a instanceof CSSTransition && a.transitionProperty === "opacity");
  const remove = () => splash.remove();
  if (fade) void fade.finished.then(remove, remove);
  else remove();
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

// One subscription for the whole FLIP batch or book turn. Only cancel
// Island's finite feedback, leaving drag and document rendering alone.
const running = new Set<Animation>();
let unsubscribe: (() => void) | undefined;

function cancelHiddenMotion() {
  if (!document.hidden && !prefersReducedMotion()) return;
  for (const animation of running) animation.cancel();
}

export function animateMotion(element: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
  const animation = element.animate(frames, options);
  if (!running.size) {
    unsubscribe = subscribeMotion(cancelHiddenMotion);
    document.addEventListener("visibilitychange", cancelHiddenMotion);
  }
  running.add(animation);
  const release = () => {
    running.delete(animation);
    if (running.size) return;
    unsubscribe?.();
    unsubscribe = undefined;
    document.removeEventListener("visibilitychange", cancelHiddenMotion);
  };
  void animation.finished.then(release, release);
  return animation;
}

/** The ink becomes legible before the sheet stops. Use individual translate
 * to preserve any transform used to position the content. */
export function animateViewEntrance(
  element: HTMLElement, x: number, y: number, fromOpacity = 0.76,
  timing?: { duration: MotionDurationToken; easing: MotionEasingToken },
) {
  const { vtDir, decoration } = document.documentElement.dataset;
  if (document.hidden || vtDir || element.closest("[inert]")) return;
  const duration = motionDurationMs(decoration === "off" ? "fast" : timing?.duration ?? "base");
  if (!duration || !element.checkVisibility({ visibilityProperty: true })) return;
  const distance = decoration === "soft" ? .6 : 1;
  const frames: Keyframe[] = decoration === "off"
    ? [{ opacity: fromOpacity, easing: motionEasing("out") }, { opacity: 1 }]
    : [
        { opacity: fromOpacity, translate: `${x * distance}px ${y * distance}px`, easing: motionEasing(timing?.easing ?? "out") },
        { opacity: 1, offset: .62 },
        { translate: "none" },
      ];
  const animation = animateMotion(element, frames, { duration });
  return () => animation.cancel();
}
