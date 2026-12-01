import { useCallback, useRef, type RefCallback } from "react";

/**
 * Wheel scrolls a horizontally overflowing strip sideways: the vertical wheel
 * (what a mouse always sends) is turned into horizontal scroll. Pair it with
 * the `scrollbar-none` class so the strip reads as a plain row of chips.
 *
 * Returns a ref callback, so a strip that unmounts and mounts again (an empty
 * state swapped for the list) keeps working without callers re-running effects.
 * React's onWheel is passive, hence the native listener: calling
 * preventDefault is what keeps the page from scrolling at the same time.
 */
export function useHorizontalWheel<T extends HTMLElement>(): RefCallback<T> {
  const detach = useRef<(() => void) | null>(null);
  return useCallback((el: T | null) => {
    detach.current?.();
    detach.current = null;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      const max = el.scrollWidth - el.clientWidth;
      // Nothing to scroll: let the page have the wheel.
      if (max <= 0) return;
      // Trackpads and tilt wheels send deltaX; scroll by whichever axis dominates.
      const delta =
        Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (delta === 0) return;
      // At either end the strip has nothing left to give, so the page keeps the
      // wheel instead of the strip swallowing it.
      const next = Math.max(0, Math.min(max, el.scrollLeft + delta));
      if (next === el.scrollLeft) return;
      event.preventDefault();
      el.scrollLeft = next;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    detach.current = () => el.removeEventListener("wheel", onWheel);
  }, []);
}
