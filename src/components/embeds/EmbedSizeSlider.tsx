import type { CSSProperties } from "react";
import { EMBED_SIZE_MAX, EMBED_SIZE_MIN, EMBED_SIZE_STEP } from "./model";

interface Props {
  width: number;
  label: string;
  onChange: (width: number) => void;
}

export default function EmbedSizeSlider({ width, label, onChange }: Props) {
  const progress = ((width - EMBED_SIZE_MIN) / (EMBED_SIZE_MAX - EMBED_SIZE_MIN)) * 100;

  return (
    <div className="md-embed-size">
      <input
        type="range"
        min={EMBED_SIZE_MIN}
        max={EMBED_SIZE_MAX}
        step={EMBED_SIZE_STEP}
        value={width}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
        data-tooltip={label}
        aria-label={label}
        className="md-embed-size-slider"
        style={{ "--slider-progress": `${progress}%` } as CSSProperties}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") event.currentTarget.blur();
        }}
      />
      <span className="md-embed-size-value">{width}px</span>
    </div>
  );
}
