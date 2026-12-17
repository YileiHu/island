import { useEffect, useState, type CSSProperties } from "react";

// Slider previews while dragging and persists on release/keyup. The displayed
// value tracks the draft so the label updates during the drag.
export function Slider({
  value,
  min,
  max,
  step,
  format,
  ariaLabel,
  className = "w-64",
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  ariaLabel?: string;
  className?: string;
  format?: (value: number) => string;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (draft !== value) onChange(draft);
  };
  const progress = max > min ? ((draft - min) / (max - min)) * 100 : 0;
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <input
        type="range"
        aria-label={ariaLabel}
        min={min}
        max={max}
        step={step}
        value={draft}
        onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        style={{ "--slider-progress": `${progress}%` } as CSSProperties}
        className="min-w-0 flex-1 cursor-pointer"
      />
      <span className="shrink-0 whitespace-nowrap text-right text-caption text-tertiary tabular-nums">
        {format ? format(draft) : draft}
      </span>
    </div>
  );
}
