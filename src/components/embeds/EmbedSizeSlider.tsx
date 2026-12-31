import { Slider } from "../Slider";
import { EMBED_SIZE_MAX, EMBED_SIZE_MIN, EMBED_SIZE_STEP } from "./model";

interface Props {
  width: number;
  label: string;
  onChange: (width: number) => void;
}

export default function EmbedSizeSlider({ width, label, onChange }: Props) {
  return (
    <Slider className="w-full" ariaLabel={label}
      min={EMBED_SIZE_MIN} max={EMBED_SIZE_MAX} step={EMBED_SIZE_STEP}
      value={width} onChange={onChange} format={value => `${value}px`} />
  );
}
