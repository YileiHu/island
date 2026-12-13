import type { HTMLAttributes } from "react";

/** A vertical divider adjusts the width on its left, in pixels or percentages. */
export function resizeSeparator({
  label, value, min, max, step, initial, onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  initial: number;
  onChange: (next: number) => void;
}): HTMLAttributes<HTMLDivElement> {
  return {
    role: "separator",
    tabIndex: 0,
    title: label,
    "aria-label": label,
    "aria-orientation": "vertical",
    "aria-valuemin": min,
    "aria-valuemax": max,
    "aria-valuenow": value,
    onDoubleClick: () => onChange(initial),
    onKeyDown: (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      let next: number;
      switch (event.key) {
        case "ArrowLeft": next = value - step; break;
        case "ArrowRight": next = value + step; break;
        case "Home": next = min; break;
        case "End": next = max; break;
        default: return;
      }
      event.preventDefault();
      event.stopPropagation();
      onChange(Math.max(min, Math.min(max, next)));
    },
  };
}
