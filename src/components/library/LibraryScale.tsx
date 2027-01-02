import { RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { useT } from "../../i18n";
import Button from "../Button";
import SelectButton from "../SelectButton";
import styles from "./LibraryRoom.module.css";
import { columnCount, defaults, gallerySpacing, scaleStops, type Display, type Layout } from "./galleryLayout";

interface LibraryScaleProps {
  width: number;
  mode: Layout;
  display: Display;
  gridGap?: number;
  commit: (scale: number) => void;
}

export default function LibraryScale({ width, mode, display, gridGap = gallerySpacing(mode, display.compact), commit }: LibraryScaleProps) {
  const { t } = useT();
  const stops = scaleStops(width, mode, display.scale, gridGap);
  const index = stops.indexOf(display.scale);
  const move = (step: number) => {
    const next = stops[index + step];
    if (next !== undefined) commit(next);
  };
  const label = (scale: number) => mode === "grid"
    ? t["gallery.layout.perRow"].replace("{count}", String(columnCount(width, scale, gridGap)))
    : `${scale}${t["gallery.layout.px"]}`;
  const options = stops.map((scale, position) => ({ value: String(position), label: label(scale) }));
  return <div data-glass-surface
    className={`${styles.dial} absolute bottom-3 right-6 z-10 flex items-center gap-1 rounded-control border border-line/60 bg-surface p-1 shadow-popover`}
    onWheel={event => {
      if (!event.ctrlKey && event.deltaY) move(event.deltaY < 0 ? 1 : -1);
    }}>
    <Button variant="ghost" size="icon-sm" title={t["imageViewer.zoomOut"]} aria-label={t["imageViewer.zoomOut"]}
      disabled={index <= 0} onClick={() => move(-1)}><ZoomOut size={16} /></Button>
    <SelectButton
      variant="pill" side="top" className="w-28 shrink-0 tabular-nums"
      ariaLabel={t["gallery.layout.scale"]}
      value={index >= 0 ? String(index) : ""} placeholder={label(display.scale)}
      options={options}
      onChange={value => {
        const next = stops[Number(value)];
        if (next !== undefined && next !== display.scale) commit(next);
      }}
    />
    <Button variant="ghost" size="icon-sm" title={t["imageViewer.zoomIn"]} aria-label={t["imageViewer.zoomIn"]}
      disabled={index >= stops.length - 1} onClick={() => move(1)}><ZoomIn size={16} /></Button>
    <Button variant="ghost" size="icon-sm" title={t["gallery.layout.resetScale"]} aria-label={t["gallery.layout.resetScale"]}
      disabled={display.scale === defaults[mode].scale}
      onClick={() => commit(defaults[mode].scale)}><RotateCcw size={16} /></Button>
  </div>;
}
