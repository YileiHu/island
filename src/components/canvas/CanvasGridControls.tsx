import { useReactFlow, useStore } from "@xyflow/react";
import { useEffect, useRef, useState } from "react";
import { Grid3X3, Magnet, Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { useT } from "../../i18n";
import { useSettings } from "../../lib/settings";
import { SETTING_META, type CanvasBackground } from "../../shared/settings";
import Button from "../Button";
import { DropdownMenu } from "../DropdownMenu";
import NumberInput from "../NumberInput";
import SegmentedToggle from "../SegmentedToggle";
import SelectButton from "../SelectButton";
import { SettingBlock, SettingRow, Slider, Toggle } from "../settings/controls";

export default function CanvasGridControls({ onPreview, onFit }: { onFit: () => void; onPreview: (grid: number | null) => void }) {
  const { t } = useT();
  const { values, set } = useSettings();
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const { zoomIn, zoomOut, zoomTo } = useReactFlow();
  const percent = useStore(state => Math.round(state.transform[2] * 100));
  const snap = values.canvas_snap_to_grid;
  const setGrid = (value: number | null) => {
    if (value !== null) set("canvas_grid_size", value);
  };

  // Switching panes can unmount the slider mid-drag.
  useEffect(() => {
    if (open) return () => onPreview(null);
  }, [open, onPreview]);

  const meta = SETTING_META.canvas_grid_size;
  if (meta.kind !== "number") return null;
  return (
    <div data-glass-surface className="absolute bottom-4 left-4 z-10 flex max-w-[calc(100%-32px)] items-center gap-1 overflow-x-auto rounded-control border border-line/60 bg-surface p-1 shadow-popover">
      <Button variant="ghost" size="icon-sm" disabled={percent <= 20} title={t["imageViewer.zoomOut"]} aria-label={t["imageViewer.zoomOut"]} onClick={() => void zoomOut()}>
        <ZoomOut size={16} />
      </Button>
      <SelectButton
        variant="pill" side="top" className="shrink-0 tabular-nums [&>button]:h-8" ariaLabel={t["canvas.zoom"]}
        value={String(percent)} placeholder={percent + "%"}
        options={[20, 50, 75, 100, 125, 150, 200, 250].map(n => ({ value: String(n), label: n + "%" }))}
        onChange={value => void zoomTo(Number(value) / 100)}
      />
      <Button variant="ghost" size="icon-sm" disabled={percent >= 250} title={t["imageViewer.zoomIn"]} aria-label={t["imageViewer.zoomIn"]} onClick={() => void zoomIn()}>
        <ZoomIn size={16} />
      </Button>
      <Button variant="ghost" size="icon-sm" title={t["canvas.fitView"]} onClick={onFit}>
        <Maximize2 size={16} />
      </Button>
      <Button
        ref={anchorRef} variant="ghost" size="icon-sm" active={open}
        title={t["canvas.gridOptions"]} aria-label={t["canvas.gridOptions"]}
        aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}
      >
        <Grid3X3 size={16} />
      </Button>
      <DropdownMenu open={open} onClose={() => setOpen(false)} anchorRef={anchorRef} side="top" align="right">
        <div role="dialog" aria-label={t["canvas.gridOptions"]} className="w-80 max-w-[calc(100vw-2rem)] px-3 py-1">
          <SettingBlock label={t["settings.canvasBackground"]}>
            <SegmentedToggle<CanvasBackground>
              stretch
              value={values.canvas_background}
              options={[
                { value: "dots", label: t["settings.canvasBgDots"] },
                { value: "lines", label: t["settings.canvasBgLines"] },
                { value: "cross", label: t["settings.canvasBgCross"] },
                { value: "none", label: t["settings.canvasBgNone"] },
              ]}
              onChange={(value) => set("canvas_background", value)}
            />
          </SettingBlock>
          <SettingBlock label={t["settings.canvasGridSize"]} description={t["settings.canvasGridSizeDesc"]}>
            <Slider
              {...meta.range}
              className="w-full"
              ariaLabel={t["settings.canvasGridSize"]}
              value={values.canvas_grid_size}
              onPreview={onPreview}
              onChange={setGrid}
              format={(draft) => (
                <NumberInput
                  {...meta.range}
                  aria-label={t["settings.canvasGridSize"]}
                  className="w-20 text-primary"
                  value={draft}
                  suffix="px"
                  onChange={setGrid}
                />
              )}
            />
          </SettingBlock>
          <SettingRow label={t["settings.canvasMinimap"]}>
            <Toggle checked={values.canvas_show_minimap} ariaLabel={t["settings.canvasMinimap"]}
              onChange={value => set("canvas_show_minimap", value)} />
          </SettingRow>
        </div>
      </DropdownMenu>
      <Button
        variant="ghost" size="icon-sm" active={snap} aria-pressed={snap}
        title={t["settings.canvasSnap"]} aria-label={t["settings.canvasSnap"]}
        onClick={() => set("canvas_snap_to_grid", !snap)}
      >
        <Magnet size={16} />
      </Button>
    </div>
  );
}
