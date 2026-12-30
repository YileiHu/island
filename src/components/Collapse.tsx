import { useAnimatedMount } from "../lib/useAnimatedMount";
import { useLayoutEffect, useRef, type ReactNode } from "react";

interface Props {
  open: boolean;
  /** `rows` collapses vertically (height); `cols` collapses horizontally (width). */
  axis?: "rows" | "cols";
  className?: string;
  /** Layout classes for the inner clipping wrapper; defaults to `overflow-hidden`. */
  innerClassName?: string;
  /** Release expensive rows after the track has finished collapsing. */
  unmountOnExit?: boolean;
  /** Let rows animate across groups once the grid has fully opened. */
  revealOverflow?: boolean;
  /** Defer optional work until the opening track settles, including reversals. */
  onEntered?: () => void;
  children: ReactNode;
}

/**
 * Shared 0fr/1fr grid collapse used by sidebar groups, collapsible cards and
 * the sidebar rail itself. The outer grid animates the track, the inner wrapper
 * clips overflow, and `inert` removes collapsed content from focus and AT.
 */
export default function Collapse({
  open,
  axis = "rows",
  className = "",
  innerClassName,
  unmountOnExit = false,
  revealOverflow = false,
  onEntered,
  children,
}: Props) {
  const { mounted } = useAnimatedMount(!unmountOnExit || open, "base");
  const clip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const inner = clip.current;
    if (!inner || !open || (!revealOverflow && !onEntered)) return;
    const transition = inner.parentElement?.getAnimations().find(animation =>
      animation instanceof CSSTransition && animation.transitionProperty.startsWith("grid-template-"));
    let current = true;
    const reveal = () => {
      if (!current) return;
      if (revealOverflow) inner.style.overflow = "visible";
      onEntered?.();
    };
    if (transition) void transition.finished.then(reveal, reveal);
    else reveal();
    return () => {
      current = false;
      if (revealOverflow) inner.style.removeProperty("overflow");
    };
  }, [open, revealOverflow, onEntered]);
  const horizontal = axis === "cols";
  const transition = horizontal
    ? "transition-[grid-template-columns]"
    : "transition-[grid-template-rows]";
  return (
    <div
      inert={!open}
      className={`grid ${transition} duration-base ease-out motion-reduce:transition-none ${className}`}
      style={horizontal
        ? { gridTemplateColumns: open ? "1fr" : "0fr" }
        : { gridTemplateRows: open ? "1fr" : "0fr" }}
    >
      <div ref={clip} className={`min-w-0 min-h-0 ${innerClassName ?? "overflow-hidden"}`}>{(open || mounted) && children}</div>
    </div>
  );
}
