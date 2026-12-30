import { motionDurationMs, prefersReducedMotion } from "../../lib/motion";

const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End", " "]);

export function viewportCenter(scroller: HTMLElement) {
  return scroller.getBoundingClientRect().top + scroller.clientTop + scroller.clientHeight / 2;
}

export function headingScrollTop(scroller: HTMLElement, headingTop: number) {
  // Put the heading just above the tracking line, allowing for pixel rounding.
  return scroller.scrollTop + headingTop - viewportCenter(scroller) + 1;
}

interface JumpTarget {
  top: number;
  measured: boolean;
}

export function createOutlineScroll() {
  let jumpFrame = 0;
  let holding = false;
  let userScrollFrom: number | null = null;
  let refresh: (() => void) | undefined;

  const cancel = () => {
    cancelAnimationFrame(jumpFrame);
    jumpFrame = 0;
    holding = false;
    userScrollFrom = null;
  };

  return {
    invalidate() {
      if (!holding) return;
      cancel();
      refresh?.();
    },

    jump(scroller: HTMLElement, locate: () => JumpTarget | null, complete?: (measured: boolean) => void) {
      cancel();
      holding = true;
      const duration = motionDurationMs("base");
      const started = performance.now();
      let previous = 0;

      const step = (now: number) => {
        jumpFrame = 0;
        const target = scroller.isConnected && scroller.clientHeight > 0 ? locate() : null;
        if (!target) {
          cancel();
          refresh?.();
          return;
        }
        const progress = duration <= 0 || prefersReducedMotion() ? 1 : Math.min(1, (now - started) / duration);
        const eased = 1 - (1 - progress) ** 3;
        const remainingStep = progress === 1 ? 1 : (eased - previous) / (1 - previous);
        previous = eased;
        const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        const top = Math.max(0, Math.min(target.top, max));
        const current = scroller.scrollTop;
        if (progress < 1 || target.measured) scroller.scrollTop = current + (top - current) * remainingStep;
        if (progress < 1 && (!target.measured || Math.abs(top - scroller.scrollTop) > 1)) {
          jumpFrame = requestAnimationFrame(step);
        } else {
          complete?.(target.measured);
        }
      };

      if (duration <= 0) step(started);
      else jumpFrame = requestAnimationFrame(step);
    },

    track(scroller: HTMLElement, input: HTMLElement, compute: () => void) {
      let frame = 0;
      const schedule = () => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (!holding) compute();
        });
      };
      const takeOver = () => {
        if (jumpFrame) {
          cancel();
          schedule();
        } else if (holding) {
          userScrollFrom = scroller.scrollTop;
        }
      };
      const onKeyDown = (event: KeyboardEvent) => {
        if (SCROLL_KEYS.has(event.key)) takeOver();
      };
      const onScroll = () => {
        if (holding && userScrollFrom !== null && scroller.scrollTop !== userScrollFrom) cancel();
        if (!holding) schedule();
      };

      refresh = schedule;
      // Both views restore their position in layout effects. Seed the
      // highlight from that geometry before the outline becomes visible.
      compute();
      scroller.addEventListener("scroll", onScroll, { passive: true });
      input.addEventListener("wheel", takeOver, { capture: true, passive: true });
      input.addEventListener("pointerdown", takeOver, true);
      input.addEventListener("keydown", onKeyDown, true);

      return {
        schedule,
        dispose() {
          cancel();
          cancelAnimationFrame(frame);
          refresh = undefined;
          scroller.removeEventListener("scroll", onScroll);
          input.removeEventListener("wheel", takeOver, true);
          input.removeEventListener("pointerdown", takeOver, true);
          input.removeEventListener("keydown", onKeyDown, true);
        },
      };
    },
  };
}
