import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceBetween,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceBetween,
  Frame,
} from "lucide-react";
import { useT } from "../../i18n";
import type { AlignMode, DistributeMode } from "../../lib/canvas/geometry";
import Button from "../Button";
import { ToolbarGroup } from "../ToolbarControls";
import styles from "./CanvasSurface.module.css";

interface Props {
  count: number;
  onAlign: (mode: AlignMode) => void;
  onDistribute: (mode: DistributeMode) => void;
  onCreateFrame: () => void;
}

export default function SelectionToolbar({ count, onAlign, onDistribute, onCreateFrame }: Props) {
  const { t } = useT();
  const canDistribute = count >= 3;

  return (
    <div data-glass-surface className={`${styles.tray} canvas-multiselect absolute bottom-4 left-1/2 z-20 max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-2 overflow-x-auto`}>
      <span aria-live="polite" className="shrink-0 px-2 text-caption font-medium tabular-nums text-[var(--accent-text)]">
        {t["batch.selected"].replace("{count}", String(count))}
      </span>
      <ToolbarGroup>
        <Button variant="ghost" size="icon-sm" onClick={() => onAlign("left")} title={t["canvas.alignLeft"]}>
          <AlignStartVertical size={16} />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={() => onAlign("centerX")} title={t["canvas.alignCenterX"]}>
          <AlignCenterVertical size={16} />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={() => onAlign("right")} title={t["canvas.alignRight"]}>
          <AlignEndVertical size={16} />
        </Button>
      </ToolbarGroup>
      <ToolbarGroup>
        <Button variant="ghost" size="icon-sm" onClick={() => onAlign("top")} title={t["canvas.alignTop"]}>
          <AlignStartHorizontal size={16} />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={() => onAlign("centerY")} title={t["canvas.alignCenterY"]}>
          <AlignCenterHorizontal size={16} />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={() => onAlign("bottom")} title={t["canvas.alignBottom"]}>
          <AlignEndHorizontal size={16} />
        </Button>
      </ToolbarGroup>
      <ToolbarGroup>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={!canDistribute}
          onClick={() => onDistribute("horizontal")}
          title={t["canvas.distributeX"]}
        >
          <AlignHorizontalSpaceBetween size={16} />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={!canDistribute}
          onClick={() => onDistribute("vertical")}
          title={t["canvas.distributeY"]}
        >
          <AlignVerticalSpaceBetween size={16} />
        </Button>
      </ToolbarGroup>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onCreateFrame}
        title={t["canvas.createFrame"]}
      >
        <Frame size={16} />
      </Button>
    </div>
  );
}
