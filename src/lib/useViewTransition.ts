import { useCallback, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { prefersReducedMotion, subscribeMotion } from "./motion";

type Transition = { finished: Promise<void>; skipTransition(): void };

/** The document owns one snapshot at a time. A later request always wins,
 * even when Chromium runs the skipped transition's update callback late. */
export function useViewTransition() {
  const current = useRef<Transition | null>(null);
  const sequence = useRef(0);
  const pendingTheme = useRef<(() => void) | null>(null);
  const cancel = useCallback(() => {
    sequence.current++;
    if (!current.current) return;
    current.current.skipTransition();
    current.current = null;
    delete document.documentElement.dataset.vtDir;
  }, []);
  useLayoutEffect(() => {
    const skip = () => current.current?.skipTransition();
    window.addEventListener("vault:locked", skip);
    const unsubscribe = subscribeMotion(skip);
    return () => {
      window.removeEventListener("vault:locked", skip);
      unsubscribe();
      cancel();
    };
  }, [cancel]);

  return useCallback((direction: "up" | "down" | "theme" | null, update: () => void) => {
    // Theme and color mode are independent settings. Flush a pending write
    // before replacing its snapshot so rapid changes preserve both values.
    const pending = pendingTheme.current;
    pendingTheme.current = null;
    cancel();
    if (pending) flushSync(pending);
    if (!direction || prefersReducedMotion() || document.hidden || !document.startViewTransition) {
      update();
      return;
    }
    // A different owner (theme or navigation) already has the document.
    if (document.documentElement.dataset.vtDir) {
      update();
      return;
    }
    const id = sequence.current;
    const root = document.documentElement;
    root.dataset.vtDir = direction;
    if (direction === "theme") pendingTheme.current = update;
    const clear = () => {
      if (sequence.current !== id) return;
      pendingTheme.current = null;
      current.current = null;
      delete root.dataset.vtDir;
    };
    try {
      const transition = document.startViewTransition(() => {
        if (sequence.current !== id) return;
        pendingTheme.current = null;
        flushSync(update);
        if (direction === "theme") return;
        // Finish only nested entrance effects before taking the new snapshot.
        // Removing an animation class during capture would replay it afterwards.
        const pane = document.querySelector<HTMLElement>(".app-main > [data-module-page]:not([inert])");
        for (const animation of pane?.getAnimations({ subtree: true }) ?? []) {
          if (!(animation instanceof CSSAnimation)) continue;
          if (/^motion-(rise(-sm)?|emphasis-(in|cursor|fill))$/.test(animation.animationName)) {
            animation.finish();
          }
        }
      });
      current.current = transition;
      // skipTransition rejects ready, but the state update still runs.
      // Only finished owns cleanup, guarded against a newer transition.
      void transition.ready.catch(() => {});
      void transition.finished.then(clear, clear);
    } catch {
      clear();
      update();
    }
  }, [cancel]);
}
