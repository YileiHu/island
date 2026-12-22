import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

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
  onHover,
  onPreview,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  ariaLabel?: string;
  className?: string;
  format?: (value: number) => ReactNode;
  onHover?: (point: { value: number; clientX: number } | null) => void;
  onPreview?: (value: number | null) => void;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    onPreview?.(null);
    if (draft !== value) onChange(draft);
  };
  const progress = max > min ? ((draft - min) / (max - min)) * 100 : 0;
  const track = (
    <input
      type="range"
      aria-label={ariaLabel}
      min={min}
      max={max}
      step={step}
      value={draft}
      onPointerMove={onHover && (event => {
        const { left, width } = event.currentTarget.getBoundingClientRect();
        if (!width) return;
        const ratio = Math.max(0, Math.min(1, (event.clientX - left) / width));
        onHover({ value: min + ratio * (max - min), clientX: left + width * ratio });
      })}
      onPointerLeave={onHover && (() => onHover(null))}
      onPointerCancel={() => { onHover?.(null); setDraft(value); onPreview?.(null); }}
      onChange={(e) => {
        const next = Number(e.target.value);
        setDraft(next);
        onPreview?.(next);
      }}
      onPointerUp={event => {
        commit();
        if (event.pointerType !== "mouse") onHover?.(null);
      }}
      onKeyUp={commit}
      onBlur={commit}
      style={{ "--slider-progress": `${progress}%` } as CSSProperties}
      className="min-w-0 flex-1 cursor-pointer"
    />
  );
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      {track}
      <div className="shrink-0 whitespace-nowrap text-right text-caption text-tertiary tabular-nums">
        {format ? format(draft) : draft}
      </div>
    </div>
  );
}
