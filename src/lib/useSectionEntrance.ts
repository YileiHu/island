import { useLayoutEffect, useRef } from "react";
import { animateViewEntrance } from "./motion";

/** Follow sidebar order only within an already visible page. The shell owns
 * initial activation and tab/module transitions. */
export function useSectionEntrance(visible: boolean, index: number) {
  const pane = useRef<HTMLDivElement>(null);
  const previous = useRef<number | null>(null);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = visible ? index : null;
    if (!visible || before === null || before === index || !pane.current || document.hidden) return;
    return animateViewEntrance(pane.current, 0, Math.sign(index - before) * 9, 0.82);
  }, [visible, index]);
  return pane;
}
