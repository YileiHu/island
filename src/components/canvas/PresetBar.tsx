import type { CanvasPreset } from "../../shared/settings";
import { PRESET_MIME } from "../../lib/canvas/presets";
import { useT } from "../../i18n";
import type { CSSProperties } from "react";
import Button from "../Button";
import desk from "../Desk.module.css";
import { canvasTintBackground } from "./canvasLabel";
import styles from "./CanvasSurface.module.css";

interface Props {
  presets: CanvasPreset[];
  onInsert: (preset: CanvasPreset) => void;
  onContextMenu: (preset: CanvasPreset, event: React.MouseEvent) => void;
}

export default function PresetBar({ presets, onInsert, onContextMenu }: Props) {
  const { t } = useT();
  if (presets.length === 0) return null;

  return (
    <div data-glass-surface className={`${styles.tray} pointer-events-auto absolute left-full top-1/2 z-20 ml-2 max-h-full w-44 max-w-[calc(100cqw-84px)] -translate-y-1/2 flex-col gap-1 overflow-y-auto`}>
      {presets.map((preset) => (
        <Button
          key={preset.id}
          type="button"
          variant="plain" size="xs"
          onClick={() => onInsert(preset)}
          draggable
          title={`${preset.name || t["canvas.presetUntitled"]} — ${t["canvas.presetDragHint"]}`}
          aria-label={preset.name || t["canvas.presetUntitled"]}
          onDragStart={(event) => {
            event.dataTransfer.setData(PRESET_MIME, JSON.stringify(preset));
            event.dataTransfer.effectAllowed = "copy";
          }}
          onContextMenu={(event) => onContextMenu(preset, event)}
          className="group w-full cursor-grab !p-0 active:cursor-grabbing"
          data-canvas-card="text"
          style={{ "--canvas-node-highlight": preset.color || undefined } as CSSProperties}
        >
          <span className={`${desk.stock} ${styles.sheet} card-interactive relative w-full min-w-0 rounded-control border px-3 py-1.5 text-left group-hover:outline group-hover:outline-1 group-hover:outline-accent group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-accent`}
            style={{ backgroundColor: canvasTintBackground(preset.color) }}>
            <span className="block truncate text-control text-primary"
              style={{ textAlign: preset.align, fontWeight: preset.bold ? 600 : 400 }}>
              {preset.name || t["canvas.presetUntitled"]}
            </span>
            <span className="block truncate text-meta tabular-nums text-tertiary">
              {preset.width} × {preset.height} · {preset.fontSize}px
            </span>
          </span>
        </Button>
      ))}
    </div>
  );
}
