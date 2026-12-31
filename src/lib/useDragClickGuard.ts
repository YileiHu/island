import { useEffect, useRef, type MouseEvent } from "react";

// A pointer drag ends with a click on the row. Swallow that click (and any
// immediate dblclick from the same release) so dragging a clickable row does
// not also select/open/close it.
export function useDragClickGuard(isDragging: boolean) {
  const dragged = useRef(false);
  const swallowedAt = useRef<number | null>(null);

  useEffect(() => {
    if (isDragging) dragged.current = true;
  }, [isDragging]);

  return {
    onPointerDownCapture: () => {
      dragged.current = false;
      swallowedAt.current = null;
    },
    onClickCapture: (e: MouseEvent) => {
      if (!dragged.current) return;
      dragged.current = false;
      swallowedAt.current = e.timeStamp;
      e.preventDefault();
      e.stopPropagation();
    },
    onDoubleClickCapture: (e: MouseEvent) => {
      if (swallowedAt.current === null) return;
      const elapsed = e.timeStamp - swallowedAt.current;
      swallowedAt.current = null;
      if (elapsed >= 0 && elapsed < 100) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
}
