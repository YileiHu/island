import { useEffect, useRef, useState } from "react";
import type { ExternalDrop } from "../../components/SortableList";
import type { PaneSide } from "./types";

export function useTabDrop(enabled: boolean, openInSplit: (id: string, side: PaneSide) => void) {
  const area = useRef<HTMLElement>(null);
  const [preview, setPreview] = useState<PaneSide | null>(null);

  // dnd-kit deltas include automatic scrolling of the tab strip. Measure
  // the pointer in viewport coordinates instead, including the release point.
  const controller = useRef<AbortController | null>(null);
  const target = useRef<PaneSide | "cancel" | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  function hit({ clientX: x, clientY: y }: PointerEvent) {
    if (!area.current) return null;
    const rect = area.current.getBoundingClientRect();
    if (y < rect.top) return null;
    if (!enabled || x < rect.left || x > rect.right || y > rect.bottom) return "cancel";
    const edge = rect.width / 4;
    if (x < rect.left + edge) return "left";
    if (x > rect.right - edge) return "right";
    return "cancel";
  }

  function cancel() {
    controller.current?.abort();
    controller.current = null;
    target.current = null;
    setPreview(null);
  }

  const externalDrop: ExternalDrop = {
    start({ activatorEvent }) {
      if (!(activatorEvent instanceof PointerEvent)) return;
      controller.current?.abort();
      controller.current = new AbortController();
      const options = { capture: true, signal: controller.current.signal };
      const measure = (event: PointerEvent) => {
        if (event.pointerId !== activatorEvent.pointerId) return;
        const side = hit(event);
        if (target.current === side) return;
        target.current = side;
        setPreview(side === "cancel" ? null : side);
      };
      window.addEventListener("pointermove", measure, options);
      window.addEventListener("pointerup", measure, options);
      window.addEventListener("blur", cancel, { signal: options.signal });
    },
    cancel,
    drop(event) {
      if (!controller.current) return true;
      const side = target.current;
      cancel();
      if (enabled && side && side !== "cancel") openInSplit(String(event.active.id), side);
      return side !== null;
    },
  };
  return { area, preview, externalDrop };
}
