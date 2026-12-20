import { MessageSquareText } from "lucide-react";
import Button from "../../Button";
import { ObjectCard } from "../../ObjectReferences";
import { whiteboardsRoot } from "../../../lib/api";
import { vaultFileUrl } from "../../editor/assetUrl";
import { useT } from "../../../i18n";
import { canvasLabelClass, canvasTintBackground } from "../canvasLabel";
import { memo, useEffect, useRef, useState, type CSSProperties } from "react";
import { Handle, NodeResizer, Position, type Node, type NodeProps } from "@xyflow/react";
import {
  MAX_NODE_HEIGHT,
  MAX_NODE_WIDTH,
  MIN_NODE_HEIGHT,
  MIN_NODE_WIDTH,
  type CanvasNode,
} from "../../../lib/canvas/model";
import { cardTypography } from "../../../lib/canvas/cardSize";

export interface NodeBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BoardNodeData extends Record<string, unknown> {
  node: CanvasNode;
  editing: boolean;
  resizable: boolean;
  placeholder: string;
  onOpenNotes?: () => void;
  onStartEdit: () => void;
  onCommitText: (text: string) => void;
  onPreviewText?: (node: CanvasNode, text: string) => void;
  onCancelEdit: () => void;
  onOpenTarget: () => void;
  onResizeEnd: (bounds: NodeBounds) => void;
}

export type BoardFlowNode = Node<BoardNodeData, "board">;

// Saved object bounds are only a geometry cache. Let React Flow measure the
// actual note embed at layout scale, independent of the viewport transform.
export function boardNodeDimensions(node: CanvasNode) {
  const measured = { width: node.width, height: node.height };
  return { measured, style: node.kind === "object" ? { width: "max-content" } : measured };
}

function BoardNode({ data, selected, dragging }: NodeProps<BoardFlowNode>) {
  const { node } = data;
  const { t } = useT();
  const [failed, setFailed] = useState("");
  const displayText = node.kind === "text" ? node.text : "";
  const [draft, setDraft] = useState(displayText);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (data.editing) {
      cancelledRef.current = false;
      setDraft(displayText);
    }
  }, [data.editing, displayText]);

  const commit = () => {
    data.onCommitText(draft);
  };

  const editing = data.editing;
  const notes = node.notes.trim();
  const showNotes = Boolean(notes && data.onOpenNotes && !editing);
  // Image color belongs only to the caption.
  const selectionColor = node.kind === "image" ? undefined : node.color;
  const highlight = selectionColor || "var(--accent)";
  const highlightRing = selectionColor
    ? `color-mix(in srgb, ${selectionColor} 22%, transparent)`
    : "var(--accent-muted)";
  const borderColor = selected || editing
    ? highlight
    : selectionColor
      ? `color-mix(in srgb, ${selectionColor} 52%, transparent)`
      : "rgb(var(--c-strong) / 0.55)";
  const background = canvasTintBackground(node.color);
  const shadow = dragging
    ? "0 12px 28px rgb(var(--c-overlay) / 0.22)"
    : "0 2px 5px rgb(var(--c-overlay) / 0.09)";
  const imageSelected = node.kind === "image" && selected;
  const boxShadow = imageSelected
    ? `0 0 0 2px ${highlight}, 0 0 0 4px ${highlightRing}`
    : selected || editing
      ? `0 0 0 1px ${highlight}, 0 0 0 ${editing ? 5 : 4}px ${highlightRing}, ${shadow}`
      : shadow;
  const textStyle: CSSProperties = {
    textAlign: node.kind === "text" ? node.align : undefined,
    ...(node.kind === "text" ? cardTypography(node) : {}),
  };
  const verticalClass = node.kind !== "text" ? "" : node.valign === "middle"
    ? "items-center"
    : node.valign === "bottom"
      ? "items-end"
      : "items-start";

  return (
    <div
      className="group relative w-full h-full"
      style={{ "--canvas-node-highlight": highlight } as CSSProperties}
      onDoubleClick={(event) => {
        event.stopPropagation();
        if (!editing) data.onStartEdit();
      }}
      onClick={(event) => {
        if (event.altKey && node.kind === "object") {
          event.stopPropagation();
          event.preventDefault();
          data.onOpenTarget();
        }
      }}
    >
      <NodeResizer
        isVisible={data.resizable}
        keepAspectRatio={node.kind === "image"}
        handleStyle={imageSelected ? { boxShadow: "none", zIndex: 1 } : undefined}
        minWidth={MIN_NODE_WIDTH}
        minHeight={MIN_NODE_HEIGHT}
        maxWidth={MAX_NODE_WIDTH}
        maxHeight={MAX_NODE_HEIGHT}
        lineClassName="canvas-resizer-line"
        handleClassName="canvas-resizer-handle"
        onResizeEnd={(_event, params) => {
          data.onResizeEnd({
            x: Math.round(params.x),
            y: Math.round(params.y),
            width: Math.round(params.width),
            height: Math.round(params.height),
          });
        }}
      />
      {node.kind === "object" ? (
        <div
          className="pointer-events-none w-max select-none rounded-card transition-shadow"
          style={{
            backgroundColor: background,
            boxShadow: selected || dragging ? boxShadow : node.color ? `0 0 0 1px ${borderColor}` : undefined,
          }}
        >
          <ObjectCard uri={node.target.uri} />
        </div>
      ) : <div
        className={`w-full h-full rounded-card transition-shadow ${node.kind === "image" ? "overflow-hidden" : "border bg-surface px-3 py-2"}`}
        style={{
          borderColor,
          backgroundColor: node.kind === "image" ? "transparent" : background,
          boxShadow: node.kind === "image" && !selected ? undefined : boxShadow,
        }}
      >
        {node.kind !== "text" ? (
          <div className="pointer-events-none flex h-full flex-col items-center justify-center select-none">
            {failed === node.src ? (
              <span className="text-caption text-muted">{t["embed.imageFailed"]}</span>
            ) : (
              <img src={vaultFileUrl(whiteboardsRoot, node.src, whiteboardsRoot)} alt={node.caption}
                className="min-h-0 w-full flex-1 object-contain" draggable={false} loading="lazy"
                onError={() => setFailed(node.src)} />
            )}
          </div>
        ) : editing ? (
          <textarea
            autoFocus
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              data.onPreviewText?.(node, event.target.value);
            }}
            onBlur={() => {
              if (cancelledRef.current) {
                cancelledRef.current = false;
                return;
              }
              commit();
            }}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Escape") {
                event.preventDefault();
                cancelledRef.current = true;
                data.onCancelEdit();
              }
            }}
            onDoubleClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
            placeholder={data.placeholder}
            style={textStyle}
            className="nodrag nowheel w-full h-full resize-none appearance-none border-0 bg-transparent p-0 text-primary caret-[var(--accent)] outline-none ring-0 focus:outline-none focus-visible:outline-none placeholder:text-faint"
          />
        ) : (
          // Overflow scroll lives on the outer box; the inner flex grows with
          // the text so middle/bottom alignment never clips overflowing lines.
          <div className="w-full h-full overflow-auto">
            <div className={`flex gap-1.5 w-full min-w-0 min-h-full ${verticalClass}`}>
              <span
                style={textStyle}
                className={`flex-1 min-w-0 break-words whitespace-pre-wrap ${displayText ? "text-primary" : "text-faint"}`}
              >
                {displayText || data.placeholder}
              </span>
            </div>
          </div>
        )}
      </div>}

      <Handle type="source" position={Position.Top} id="top" className="canvas-handle" />
      <Handle type="source" position={Position.Left} id="left" className="canvas-handle" />
      <Handle type="source" position={Position.Bottom} id="bottom" className="canvas-handle" />

      {node.kind !== "text" && node.caption.trim() && (
        <div
          className={`pointer-events-none absolute left-1/2 top-full mt-2 w-max -translate-x-1/2 ${canvasLabelClass(selected)}`}
          style={{ backgroundColor: background }}
        >
          <span className="block max-w-40 truncate">{node.caption}</span>
        </div>
      )}

      {showNotes && (
        <Button
          type="button"
          variant="secondary"
          size="icon-xs"
          className="nodrag nopan !absolute right-1 top-1 z-10 bg-surface shadow-popover hover:!bg-hover"
          title={notes}
          data-tooltip-plain=""
          aria-label={t["canvas.notes"]}
          onPointerDown={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            data.onOpenNotes?.();
          }}
        >
          <MessageSquareText size={14} />
        </Button>
      )}

      <Handle type="source" position={Position.Right} id="right" className="canvas-handle" />
    </div>
  );
}

export default memo(BoardNode);
