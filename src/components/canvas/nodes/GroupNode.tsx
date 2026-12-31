import { Frame, Lock } from "lucide-react";
import { memo, type CSSProperties } from "react";
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react";
import { useT } from "../../../i18n";
import type { CanvasGroup } from "../../../lib/canvas/model";
import { canvasTintBackground } from "../canvasLabel";
import styles from "../CanvasSurface.module.css";
import { BoardResizer, type NodeBounds } from "./BoardNode";

export interface GroupFlowNodeData extends Record<string, unknown> {
  group: CanvasGroup;
  placeholder: string;
  resizable: boolean;
  onRename: () => void;
  onResizeEnd: (bounds: NodeBounds) => void;
  onInsertCardAt: (position: { x: number; y: number }) => void;
}

export type GroupFlowNode = Node<GroupFlowNodeData, "frame">;

function GroupNode({ data, selected }: NodeProps<GroupFlowNode>) {
  const { screenToFlowPosition } = useReactFlow();
  const { t } = useT();
  const { group } = data;
  const title = group.name || data.placeholder;
  const status = group.locked ? t["canvas.frameLockedHint"] : !group.moveContents ? t["canvas.frameMoveContentsHint"] : "";
  const StatusIcon = group.locked ? Lock : Frame;

  return (
    <div
      className={`${styles.item} ${styles.frame} relative h-full w-full rounded-card`}
      data-selected={selected || undefined}
      style={{ "--canvas-node-highlight": group.color || undefined } as CSSProperties}
      onDoubleClick={(event) => {
        event.stopPropagation();
        data.onInsertCardAt(screenToFlowPosition({ x: event.clientX, y: event.clientY }));
      }}
    >
      {data.resizable && <BoardResizer kind="frame" onResizeEnd={data.onResizeEnd} />}
      <div className={`${styles.frameBody} pointer-events-none absolute inset-0 rounded-card border ${group.moveContents ? "" : "border-dashed"}`} />
      {(title || status) && <div
        className={`${styles.frameTab} absolute left-3 flex max-w-[calc(100%-24px)] items-center gap-1.5 border bg-surface px-2 py-1 text-caption font-medium ${
          group.name ? "text-primary" : "text-muted"
        }`}
        style={{ backgroundColor: canvasTintBackground(group.color) }}
        data-tooltip={[title, status].filter(Boolean).join(" · ")}
        data-tooltip-plain=""
        onDoubleClick={(event) => {
          event.stopPropagation();
          data.onRename();
        }}
      >
        {status && <StatusIcon size={13} className="shrink-0" aria-label={status} />}
        {title && <span className="truncate">{title}</span>}
      </div>}
    </div>
  );
}

export default memo(GroupNode);
