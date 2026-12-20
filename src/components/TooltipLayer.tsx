import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import FloatingTooltip from "./FloatingTooltip";
import { animateMotion, motionDurationMs, motionEasing, prefersReducedMotion } from "../lib/motion";

type Hint = { anchor: Element; text: string; dismiss: () => void };

function anchorOf(target: EventTarget | null) {
  return target instanceof Element ? target.closest("[data-tooltip]") : null;
}

// One delegated listener set per window, including portals and embedded React roots.
// Only a completed dwell changes React state. No pointer tracking or idle timer.
export default function TooltipLayer() {
  const [hint, setHint] = useState<Hint | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    let anchor: Element | null = null;
    let timer: number | undefined;
    let keyboard = false;
    let warmUntil = 0;

    function dismiss() {
      if (!anchor) return;
      anchor = null;
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      } else {
        warmUntil = performance.now() + 500;
        setHint(null);
      }
    }

    function request(next: Element | null, fromKeyboard: boolean) {
      if (next === anchor) return;
      dismiss();
      if (!next?.getAttribute("data-tooltip")) return;
      anchor = next;
      keyboard = fromKeyboard;
      timer = window.setTimeout(() => {
        const text = next.getAttribute("data-tooltip");
        if (!text || !next.isConnected || next.closest("[inert]") ||
            !next.checkVisibility({ visibilityProperty: true })) {
          dismiss();
          return;
        }
        timer = undefined;
        setHint({ anchor: next, text, dismiss });
      }, fromKeyboard || performance.now() < warmUntil ? 80 : 500);
    }

    document.addEventListener("pointerover", (event) => {
      if (event.buttons || event.pointerType === "touch") return;
      const next = anchorOf(event.target);
      // Crossing a button's SVG children must not re-arm a dismissed hint.
      if (next !== anchorOf(event.relatedTarget)) request(next, false);
    }, options);
    document.addEventListener("pointerout", (event) => {
      if (anchor && !keyboard && anchorOf(event.relatedTarget) !== anchor) dismiss();
    }, options);
    document.addEventListener("focusin", (event) => {
      if (event.target instanceof Element && event.target.matches(":focus-visible")) {
        request(anchorOf(event.target), true);
      }
    }, options);
    document.addEventListener("focusout", () => { if (keyboard) dismiss(); }, options);
    for (const type of ["pointerdown", "pointercancel", "click", "contextmenu", "keydown", "scroll", "dragstart", "visibilitychange"]) {
      document.addEventListener(type, dismiss, options);
    }
    window.addEventListener("blur", dismiss, { signal: controller.signal });
    window.addEventListener("resize", dismiss, options);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!hint || !box) return;
    const { anchor, dismiss } = hint;
    const rect = anchor.getBoundingClientRect();
    if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= innerHeight ||
        rect.right <= 0 || rect.left >= innerWidth) {
      dismiss();
      return;
    }
    const gap = 8;
    const width = box.offsetWidth;
    const height = box.offsetHeight;
    const clamp = (value: number, limit: number) => Math.max(gap, Math.min(value, limit - gap));
    const above = rect.top >= height + gap * 2 ||
      (rect.bottom + height + gap * 2 > innerHeight && rect.top > innerHeight - rect.bottom);
    const side = anchor.matches('[data-tooltip-side="right"]') && rect.right + width + gap * 2 <= innerWidth;
    const x = side ? rect.right + gap : rect.left + (rect.width - width) / 2;
    const y = side ? rect.top + (rect.height - height) / 2 :
      above ? rect.top - height - gap : rect.bottom + gap;
    box.style.left = Math.round(clamp(x, innerWidth - width)) + "px";
    box.style.top = Math.round(clamp(y, innerHeight - height)) + "px";
    let entrance: Animation | undefined;
    if (!prefersReducedMotion()) {
      entrance = animateMotion(box, [{ opacity: 0, transform: side ? "translateX(-2px)" : above ? "translateY(2px)" : "translateY(-2px)" }, { opacity: 1, transform: "none" }],
        { duration: motionDurationMs("fast"), easing: motionEasing("out") });
    }

    const describe = anchor.getAttribute("aria-label") !== hint.text && !anchor.closest('[aria-hidden="true"]');
    const previous = anchor.getAttribute("aria-describedby");
    const description = previous ? previous + " " + id : id;
    if (describe) anchor.setAttribute("aria-describedby", description);
    // Observe only the visible target. A removed/hidden row no longer has a box.
    const observer = new ResizeObserver(() => {
      if (!anchor.isConnected || !anchor.getClientRects().length) dismiss();
    });
    observer.observe(anchor);
    return () => {
      entrance?.cancel();
      observer.disconnect();
      if (describe && anchor.getAttribute("aria-describedby") === description) {
        if (previous) anchor.setAttribute("aria-describedby", previous);
        else anchor.removeAttribute("aria-describedby");
      }
    };
  }, [hint, id]);

  if (!hint) return null;
  const [label, keys] = hint.text.split(/\t(?=[^\t\n]+$)/);
  const [first, ...details] = label.split("\n");
  return createPortal(
    <FloatingTooltip
      ref={ref}
      id={id}
      className="fixed w-max overflow-hidden text-primary [overflow-wrap:anywhere]"
      style={{ zIndex: 100, whiteSpace: "pre-wrap", maxWidth: "min(320px, 100vw - 16px)", maxHeight: "calc(100vh - 16px)" }}
    >
      {hint.anchor.hasAttribute("data-tooltip-plain") ? hint.text : keys ? (
        <span className="flex items-center justify-between gap-4">
          <span>{label}</span><span className="text-faint">{keys}</span>
        </span>
      ) : details.length ? (
        <span className={`flex flex-col gap-0.5 ${/[\\/]/.test(hint.text) ? "text-left" : "text-center"}`}>
          <span className="font-medium text-[var(--accent-text)]">{first}</span>
          <span className="text-faint">{details.join("\n")}</span>
        </span>
      ) : hint.text}
    </FloatingTooltip>,
    document.body,
  );
}
