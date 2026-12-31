import { ImageOff, MessageSquareText } from "lucide-react";
import Button from "../../Button";
import { Textarea } from "../../Input";
import { ObjectCard } from "../../ObjectReferences";
import desk from "../../Desk.module.css";
import styles from "../CanvasSurface.module.css";
import { whiteboardsRoot } from "../../../lib/api";
import { vaultFileUrl } from "../../editor/assetUrl";
import { useT } from "../../../i18n";
import { canvasLabelClass, canvasTintBackground } from "../canvasLabel";
import { memo, useEffect, useRef, useState, type CSSProperties } from "react";
import { Handle, NodeResizer, Position, useNodeId, useStore, type Node, type NodeProps } from "@xyflow/react";
import {
  MAX_GROUP_HEIGHT,
  MAX_GROUP_WIDTH,
  MAX_NODE_HEIGHT,
  MAX_NODE_WIDTH,
  MIN_GROUP_HEIGHT,
  MIN_GROUP_WIDTH,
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

// Object bounds cache the measured preview until the user sizes a photo.
export function boardNodeDimensions(node: CanvasNode) {
  const measured = { width: node.width, height: node.height };
  return { measured, style: node.kind === "object" && !node.photoSized ? { width: "max-content" } : measured };
}

export function BoardResizer({ kind, onResizeEnd }: {
  kind: CanvasNode["kind"] | "frame";
  onResizeEnd: BoardNodeData["onResizeEnd"];
}) {
  const frame = kind === "frame";
  const id = useNodeId();
  const size = useStore(state => {
    const node = id && state.nodeLookup.get(id);
    return node && node.resizing ? node.measured : null;
  });
  return <>
    <NodeResizer
      keepAspectRatio={kind === "image"}
      minWidth={frame ? MIN_GROUP_WIDTH : MIN_NODE_WIDTH}
      minHeight={frame ? MIN_GROUP_HEIGHT : MIN_NODE_HEIGHT}
      maxWidth={frame ? MAX_GROUP_WIDTH : MAX_NODE_WIDTH}
      maxHeight={frame ? MAX_GROUP_HEIGHT : MAX_NODE_HEIGHT}
      lineClassName="canvas-resizer-line"
      handleClassName="canvas-resizer-handle"
      onResizeEnd={(_event, { x, y, width, height }) => onResizeEnd({
        x: Math.round(x), y: Math.round(y),
        width: Math.round(width), height: Math.round(height),
      })}
    />
    {size?.width && size.height ? <span className="md-embed-size-badge" aria-hidden>
      {Math.round(size.width)} × {Math.round(size.height)}
    </span> : null}
  </>;
}

function BoardNode({ data, selected, id }: NodeProps<BoardFlowNode>) {
  const { node } = data;
  const { t } = useT();
  const [failed, setFailed] = useState("");
  const [photoReady, setPhotoReady] = useState(false);
  const photo = node.kind === "object" && photoReady;
  const dragWidth = useStore(state => {
    const live = photo && state.nodeLookup.get(id);
    return live && live.resizing ? live.measured.width : undefined;
  });
  const fixedPhoto = node.kind === "object" && (node.photoSized || dragWidth != null);
  const displayText = node.kind === "text" ? node.text : "";
  const [draft, setDraft] = useState(displayText);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (data.editing) {
      cancelledRef.current = false;
      setDraft(displayText);
    }
  }, [data.editing, displayText]);

  const editing = data.editing;
  const notes = node.notes.trim();
  const showNotes = Boolean(notes && data.onOpenNotes && !editing);
  // Image color belongs only to the caption.
  const background = canvasTintBackground(node.color);
  const tint = node.kind === "image" ? undefined : node.color || undefined;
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
      className={`${styles.item} relative h-full w-full ${node.kind === "image" ? "rounded-control" : "rounded-card"}`}
      data-selected={selected || editing || undefined}
      data-canvas-card={node.kind}
      style={{ "--canvas-node-highlight": tint } as CSSProperties}
      onDoubleClick={(event) => {
        event.stopPropagation();
        if (!editing) data.onStartEdit();
      }}
      onClick={(event) => {
        if (event.altKey && node.kind !== "text") {
          event.stopPropagation();
          event.preventDefault();
          data.onOpenTarget();
        }
      }}
    >
      {data.resizable && (node.kind !== "object" || photo) &&
        <BoardResizer kind={photo ? "image" : node.kind} onResizeEnd={data.onResizeEnd} />}
      {node.kind === "object" ? (
        <div className={`pointer-events-none select-none ${fixedPhoto ? "size-full overflow-hidden" : "w-max"}`}>
          <ObjectCard uri={node.target.uri} onPhotoReady={setPhotoReady}
            photoWidth={fixedPhoto ? dragWidth ?? node.width : undefined} />
        </div>
      ) : node.kind === "image" ? (
        failed === node.src ? (
          <span className="flex items-center gap-1 text-caption text-muted">
            <ImageOff size={14} aria-hidden />{t["embed.imageFailed"]}
          </span>
        ) : (
          <img src={vaultFileUrl(whiteboardsRoot, node.src, whiteboardsRoot)} alt={node.caption}
            className="pointer-events-none h-auto w-full select-none" draggable={false} loading="lazy"
            onLoad={({ currentTarget: img }) => {
              // Minimum node dimensions can leave room above or beside the photo.
              // Fit the element itself so the rounded edge stays on the pixels.
              if (img.naturalHeight) img.style.width = `${100 * img.naturalWidth / img.naturalHeight}cqh`;
            }}
            onError={() => setFailed(node.src)} />
        )
      ) : <div
        className={`${desk.stock} ${styles.sheet} relative flex h-full w-full rounded-card border px-3 py-2 ${verticalClass}`}
        style={{ backgroundColor: background }}
      >
        {editing ? (
          <Textarea
            autoFocus
            aria-label={t["canvas.editText"]}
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
              data.onCommitText(draft);
            }}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Escape" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                cancelledRef.current = true;
                data.onCancelEdit();
              }
            }}
            onDoubleClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
            placeholder={data.placeholder}
            style={textStyle}
            className="nodrag nowheel max-h-full w-full min-w-0 resize-none text-primary caret-[var(--accent)] focus-visible:outline-none"
          />
        ) : (
          // Overflow scroll lives on the outer box; the inner flex grows with
          // the text so middle/bottom alignment never clips overflowing lines.
          <div className="h-full w-full min-w-0 overflow-auto">
            <div className={`flex min-h-full w-full min-w-0 ${verticalClass}`}>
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
          className={`absolute left-1/2 top-full mt-2 w-max max-w-full -translate-x-1/2 ${canvasLabelClass(selected)}`}
          style={{ backgroundColor: background }}
          data-tooltip={node.caption}
          data-tooltip-plain=""
        >
          <span className="line-clamp-2 max-w-sm whitespace-pre-wrap break-words text-center">{node.caption}</span>
        </div>
      )}

      {showNotes && (
        <Button
          type="button"
          variant="soft"
          size="icon-xs"
          className="nodrag nopan !absolute bottom-full right-3 z-10 mb-1"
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
