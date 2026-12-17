import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { resizeSeparator } from "../lib/resizeSeparator";

type Props = Parameters<typeof resizeSeparator>[0] & {
  unit: "px" | "%";
  onPreview: (value: number) => void;
};

interface Drag {
  id: number;
  startX: number;
  startValue: number;
  scale: number;
  value: number;
  restore: () => void;
}

/** Resize the left pane without jumping to the pointer's offset inside the hit area. */
export default function ResizeHandle({ unit, onPreview, ...separator }: Props) {
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState(false);
  const { value, min, max, onChange } = separator;

  useLayoutEffect(() => () => {
    drag.current?.restore();
    drag.current = null;
  }, []);

  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary || drag.current) return;
    const width = event.currentTarget.parentElement?.getBoundingClientRect().width;
    if (!width) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const { style } = document.body;
    const { userSelect, cursor } = style;
    drag.current = {
      id: event.pointerId, startX: event.clientX, startValue: value, value,
      scale: unit === "%" ? 100 / width : 1,
      restore: () => {
        style.userSelect = userSelect;
        style.cursor = cursor;
      },
    };
    style.userSelect = "none";
    style.cursor = "col-resize";
    setDragging(true);
  };

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const session = drag.current;
    if (!session || session.id !== event.pointerId) return;
    const next = session.startValue + (event.clientX - session.startX) * session.scale;
    session.value = Math.max(min, Math.min(max, next));
    onPreview(session.value);
  };

  const finish = (event: PointerEvent<HTMLDivElement>) => {
    const session = drag.current;
    if (!session || session.id !== event.pointerId) return;
    drag.current = null;
    session.restore();
    setDragging(false);
    if (session.value !== session.startValue) onChange(session.value);
  };

  return (
    <div
      {...resizeSeparator({ ...separator, value: Math.round(value) })}
      style={unit === "px" ? { WebkitAppRegion: "no-drag" } as React.CSSProperties : undefined}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      className={`${unit === "px" ? "absolute inset-y-0 right-0" : "relative"} z-10 w-px flex-shrink-0 cursor-col-resize touch-none after:absolute after:inset-y-0 after:-inset-x-1.5 after:transition-colors ${
        dragging ? "bg-accent after:bg-accent/20" : "bg-strong/60 hover:bg-accent hover:after:bg-accent/10 focus-visible:bg-accent"
      }`}
    />
  );
}
