import type { CanvasPreset } from "../../shared/settings";
import { PRESET_MIME } from "../../lib/canvas/presets";
import { useT } from "../../i18n";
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
        <button
          key={preset.id}
          type="button"
          onClick={() => onInsert(preset)}
          draggable
          data-tooltip={`${preset.name || t["canvas.presetUntitled"]} — ${t["canvas.presetDragHint"]}`}
          aria-label={preset.name || t["canvas.presetUntitled"]}
          onDragStart={(event) => {
            event.dataTransfer.setData(PRESET_MIME, JSON.stringify(preset));
            event.dataTransfer.effectAllowed = "copy";
          }}
          onContextMenu={(event) => onContextMenu(preset, event)}
          className="flex h-8 max-w-44 shrink-0 cursor-grab items-center rounded-chip border px-2 text-caption text-secondary transition-shadow hover:ring-1 hover:ring-[var(--accent)] active:cursor-grabbing"
          style={{
            borderColor: preset.color
              ? `color-mix(in srgb, ${preset.color} 55%, transparent)`
              : "rgb(var(--c-line))",
            backgroundColor: preset.color
              ? `color-mix(in srgb, ${preset.color} 12%, rgb(var(--c-surface)))`
              : undefined,
          }}
        >
          <span className="min-w-0 truncate">
            {preset.name || t["canvas.presetUntitled"]}
          </span>
        </button>
      ))}
    </div>
  );
}
