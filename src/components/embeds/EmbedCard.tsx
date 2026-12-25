import {
  lazy, Suspense, useEffect, useRef, useState,
  type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode,
} from "react";
import type { Translation } from "../../i18n/zh";
import { BookOpen } from "lucide-react";
import { Tide } from "../TideLoader";
import { miniature } from "../CanvasMiniature";
import type { ImageSize } from "../editor/imageSize";
import { imagePlaceholder, observeNoteImage, supportsPreview } from "../../lib/noteImage";
import { assetSrc } from "../editor/assetUrl";
import type { ViewerImage } from "../ImageViewer";
import { pdfCoverUrl } from "../pdf/types";
import {
  EMBED_SIZE_MAX,
  IMAGE_WIDTH_MIN,
  IMAGE_WIDTH_STEP,
  clampEmbedSize,
  clampImageSize,
  CANVAS_PREVIEW_RATIO,
  snapImageWidth,
  type EmbedSpec,
  type ImageAlign,
} from "./model";
import type { EmbedLoadResult } from "./loader";
import type { AssetContext } from "../editor/assetUrl";
import type { FileObjectKind } from "../../shared/models";

// Only the canvas preview chunk imports @xyflow/react.
const CanvasEmbedPreview = lazy(() => import("./CanvasEmbedPreview"));

export interface EmbedLabels {
  open: string;
  size: string;
  label: string;
  loading: string;
  missing: string;
  corrupt: string;
  unreadable?: string;
  unsupported?: string;
  emptyCanvas: string;
  imageFailed: string;
  pageCount: string;
  caption?: string;
  captionPlaceholder?: string;
  widthHandle?: string;
}

export function embedLabelsFor(t: Translation): EmbedLabels {
  return {
    open: t["embed.open"],
    size: t["embed.size"],
    label: t["embed.label"],
    loading: t["embed.loading"],
    missing: t["issue.brokenRef"],
    corrupt: t["issue.invalid"],
    unreadable: t["issue.unreadable"],
    unsupported: t["issue.unsupported"],
    emptyCanvas: t["embed.emptyCanvas"],
    imageFailed: t["embed.imageFailed"],
    pageCount: t["embed.pageCount"],
    caption: t["embed.caption"],
    captionPlaceholder: t["embed.captionPlaceholder"],
    widthHandle: t["embed.widthHandle"],
  };
}

export const DEFAULT_EMBED_LABELS: EmbedLabels = {
  open: "Open",
  size: "Width",
  label: "Caption",
  loading: "Loading...",
  missing: "Target not found",
  corrupt: "File is corrupted",
  emptyCanvas: "Empty whiteboard",
  imageFailed: "Image failed to load",
  pageCount: "{count} pages",
  caption: "Caption",
  captionPlaceholder: "Add a caption",
  widthHandle: "Image width",
};

export const DEFAULT_EMBED_CANVAS_WIDTH = EMBED_SIZE_MAX;

export interface EmbedCardProps {
  spec: Omit<EmbedSpec, "kind"> & { kind: EmbedSpec["kind"] | FileObjectKind };
  ctx: AssetContext;
  /** Object references resolve by ID and must never fall back to a path lookup. */
  resolved?: EmbedLoadResult;
  editable: boolean;
  labels: EmbedLabels;
  onOpen: () => void;
  /** Clicking an image opens the shared viewer instead of the embed target. */
  onOpenImage?: (image: ViewerImage) => void;
  onSizeCommit?: (size: ImageSize | null) => void;
  onLabelCommit?: (label: string) => void;
  /** Type icon shown before the title on object-reference previews. */
  leading?: ReactNode;
  /** Fallback heading for kinds without a title row (canvas references). */
  heading?: string;
  /** Avoid recursive boards and nested React Flow handles inside a node. */
  insideBoard?: boolean;
}

function StateLine({ text, error = false }: { text: string; error?: boolean }) {
  return (
    <div className={`md-embed-state${error ? " md-embed-state-error" : ""}`}>
      <span>{text}</span>
    </div>
  );
}

function LoadingLine({ text }: { text: string }) {
  return (
    <div className="md-embed-state">
      <Tide width={21} />
      <span>{text}</span>
    </div>
  );
}

// Width the card may grow to: the line the card sits in. The editor wrapper is
// a full-width flex row, so its clientWidth is the usable text width.
function availableWidth(card: HTMLElement | null): number {
  if (!card) return IMAGE_WIDTH_MIN;
  const area = card.closest<HTMLElement>(".cm-md-embed-preview") ?? card.parentElement;
  return Math.max(IMAGE_WIDTH_MIN, Math.round(area?.clientWidth ?? 0));
}

export default function EmbedCard({
  spec,
  ctx,
  resolved: result,
  editable,
  labels,
  onOpen,
  onOpenImage,
  onSizeCommit,
  onLabelCommit,
  leading,
  heading,
  insideBoard,
}: EmbedCardProps) {
  const isImage = spec.kind === "image";
  const [localSize, setLocalSize] = useState<ImageSize | null>(
    () => (isImage ? clampImageSize(spec.size) : clampEmbedSize(spec.size)),
  );
  const [imgFailed, setImgFailed] = useState(false);
  const [pdfCoverFailed, setPdfCoverFailed] = useState(false);
  const [labelDraft, setLabelDraft] = useState(spec.label ?? "");
  const [captionEditing, setCaptionEditing] = useState(false);
  // Width while a handle is being dragged; null when idle, so the committed
  // size stays the source of truth between drags.
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const [maxWidth, setMaxWidth] = useState(0);
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const captionRef = useRef<HTMLInputElement>(null);
  const imageSrc = isImage ? assetSrc(spec.target, ctx) : "";
  const deferred = supportsPreview(imageSrc);
  useEffect(() => {
    const image = imgRef.current;
    if (!image || !deferred || imgFailed) return;
    return observeNoteImage(image, imageSrc);
  }, [imageSrc, deferred, imgFailed]);

  useEffect(() => {
    setLocalSize(isImage ? clampImageSize(spec.size) : clampEmbedSize(spec.size));
    // The committed size just arrived: drop the transient drag width and the
    // resize chrome together to avoid displaying the old size during handoff.
    setDragWidth(null);
    frameRef.current?.classList.remove("is-resizing");
  }, [isImage, spec.size?.width, spec.size?.height]);

  useEffect(() => {
    setLabelDraft(spec.label ?? "");
  }, [spec.label]);

  useEffect(() => {
    if (captionEditing) captionRef.current?.select();
  }, [captionEditing]);

  // A drag can end in unmount (the committed size rebuilds the widget); never
  // leave the document stuck in the resize cursor.
  useEffect(() => () => {
    document.body.style.cursor = "";
  }, []);

  useEffect(() => {
    const measure = () => setMaxWidth(availableWidth(frameRef.current));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    setImgFailed(false);
    setPdfCoverFailed(false);
  }, [spec.target]);

  const data = result?.status === "ready" ? result.data : null;

  const canOpen = spec.kind === "link" || !!data;

  const commitLabel = () => {
    if (!onLabelCommit) return;
    const next = labelDraft.trim();
    if (next === (spec.label ?? "")) return;
    onLabelCommit(next);
  };

  const closeCaption = (save: boolean) => {
    if (!captionEditing) return;
    setCaptionEditing(false);
    if (save) commitLabel();
    else setLabelDraft(spec.label ?? "");
  };

  const align: ImageAlign = spec.align ?? "center";
  const canHandle = editable && isImage && !imgFailed && Boolean(onSizeCommit);
  const canvasWidth = localSize?.width ?? DEFAULT_EMBED_CANVAS_WIDTH;
  const canvasHeight = localSize?.height ?? Math.round(canvasWidth * CANVAS_PREVIEW_RATIO);

  const imageStyle: CSSProperties | undefined = dragWidth != null
    ? { width: dragWidth, height: "auto" }
    : localSize
      ? { width: localSize.width, height: localSize.height ?? "auto" }
      : undefined;

  // Dragging one edge of a centered image moves the opposite edge too, so the
  // width changes twice as fast — that keeps the grabbed handle under the
  // pointer. Left/right aligned images are anchored on one side and only expose
  // the handle that can actually move.
  const startResize = (event: ReactPointerEvent<HTMLDivElement>, side: "left" | "right") => {
    const frame = frameRef.current;
    const img = imgRef.current;
    if (!onSizeCommit || !frame || !img) return;
    event.preventDefault();
    event.stopPropagation();
    const startWidth = img.getBoundingClientRect().width;
    const limit = availableWidth(frame);
    const startX = event.clientX;
    const factor = align === "center" ? 2 : 1;
    const direction = side === "left" ? -1 : 1;
    const handle = event.currentTarget;
    let next = Math.round(startWidth);
    handle.setPointerCapture(event.pointerId);
    frame.classList.add("is-resizing");
    document.body.style.cursor = "ew-resize";
    setDragWidth(next);
    const move = (moveEvent: PointerEvent) => {
      const raw = startWidth + (moveEvent.clientX - startX) * direction * factor;
      next = snapImageWidth(raw, limit);
      setDragWidth(next);
    };
    const settle = () => {
      frame.classList.remove("is-resizing");
      setDragWidth((current) => (current === next ? null : current));
    };
    const finish = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("pointercancel", finish);
      document.body.style.cursor = "";
      if (Math.abs(next - startWidth) < 2) {
        settle();
        return;
      }
      // Keep the dragged width (and the hidden toolbar) until the new spec
      // lands: snapping back to the old width for one frame is what reads as a
      // flicker on release. The safety timer covers a commit that never lands
      // because the source changed mid-drag.
      onSizeCommit({ width: next });
      window.setTimeout(settle, 300);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", finish);
    handle.addEventListener("pointercancel", finish);
  };

  const onHandleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>, side: "left" | "right") => {
    if (!onSizeCommit) return;
    const current = localSize?.width ?? Math.round(imgRef.current?.getBoundingClientRect().width ?? IMAGE_WIDTH_MIN);
    const limit = maxWidth || availableWidth(frameRef.current);
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      event.stopPropagation();
      onSizeCommit({ width: event.key === "Home" ? IMAGE_WIDTH_MIN : snapImageWidth(limit, limit) });
      return;
    }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const step = event.shiftKey ? 50 : 10;
    const direction = side === "left" ? -1 : 1;
    const delta = (event.key === "ArrowLeft" ? -step : step) * direction;
    event.preventDefault();
    event.stopPropagation();
    // Start from the ruler so a legacy odd width joins the grid on the first press.
    const base = Math.round(current / IMAGE_WIDTH_STEP) * IMAGE_WIDTH_STEP;
    onSizeCommit({ width: snapImageWidth(base + delta, limit) });
  };


  const body = (() => {
    if (spec.kind === "image") {
      if (imgFailed) return <StateLine text={labels.imageFailed} error />;
      return (
        <>
          {/* Handles are positioned against the image, not the card: a caption
              below would otherwise pull the vertical centre down. */}
          <span className="md-embed-image-box">
            <img
              ref={imgRef}
              src={deferred ? imagePlaceholder() : imageSrc}
              data-original={deferred ? imageSrc : undefined}
              decoding="async"
              alt={spec.label ?? ""}
              style={imageStyle}
              loading={deferred ? "eager" : "lazy"}
              draggable={false}
              className={onOpenImage ? "cursor-zoom-in" : undefined}
              onClick={
                onOpenImage
                  ? (event) => {
                    // Keep the click off the card / block-activation handlers.
                    event.stopPropagation();
                    onOpenImage({
                      src: imageSrc,
                      alt: spec.label || undefined,
                    });
                  }
                  : undefined
              }
              onError={() => setImgFailed(true)}
            />
            {canHandle && align !== "left" && (
              <div
                className="md-embed-handle is-left"
                role="slider"
                tabIndex={0}
                aria-orientation="horizontal"
                aria-label={labels.widthHandle ?? labels.size}
                aria-valuemin={IMAGE_WIDTH_MIN}
                aria-valuemax={maxWidth || 4000}
                aria-valuenow={dragWidth ?? localSize?.width ?? IMAGE_WIDTH_MIN}
                onPointerDown={(event) => startResize(event, "left")}
                onKeyDown={(event) => onHandleKeyDown(event, "left")}
              />
            )}
            {canHandle && align !== "right" && (
              <div
                className="md-embed-handle is-right"
                role="slider"
                tabIndex={0}
                aria-orientation="horizontal"
                aria-label={labels.widthHandle ?? labels.size}
                aria-valuemin={IMAGE_WIDTH_MIN}
                aria-valuemax={maxWidth || 4000}
                aria-valuenow={dragWidth ?? localSize?.width ?? IMAGE_WIDTH_MIN}
                onPointerDown={(event) => startResize(event, "right")}
                onKeyDown={(event) => onHandleKeyDown(event, "right")}
              />
            )}
            {dragWidth != null && <span className="md-embed-size-badge">{dragWidth}px</span>}
          </span>
          {captionEditing && onLabelCommit ? (
            <input
              ref={captionRef}
              className="md-embed-caption-input"
              value={labelDraft}
              placeholder={labels.captionPlaceholder ?? ""}
              spellCheck={false}
              aria-label={labels.caption ?? labels.label}
              onChange={(event) => setLabelDraft(event.target.value)}
              onBlur={() => closeCaption(true)}
              onMouseDown={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  closeCaption(true);
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  closeCaption(false);
                }
              }}
            />
          ) : spec.label ? (
            <span
              className="md-embed-caption"
              // Keeps the editor from treating the click as "activate the
              // block" — the caption is editable, not source.
              onMouseDown={editable && onLabelCommit ? (event) => event.stopPropagation() : undefined}
              onClick={editable && onLabelCommit ? () => setCaptionEditing(true) : undefined}
            >
              {spec.label}
            </span>
          ) : null}
        </>
      );
    }

    if (spec.kind === "link") {
      const domain = (() => {
        try { return new URL(spec.target).hostname || spec.target; } catch { return spec.target; }
      })();
      return (
        <div className="md-embed-link-body">
          <span className="md-embed-link-domain">{domain}</span>
          <span className="md-embed-link-label">{spec.label || domain}</span>
        </div>
      );
    }

    if ((!result || result.status === "loading") && spec.kind !== "canvas") {
      return <LoadingLine text={labels.loading} />;
    }
    if (result?.status === "error") return <StateLine text={labels.unreadable ?? labels.imageFailed} error />;
    if (result?.status === "missing") return <StateLine text={labels.missing} error />;
    if (result?.status === "corrupt") return <StateLine text={result.unsupported ? labels.unsupported ?? labels.corrupt : labels.corrupt} error />;

    if (data?.kind === "note") {
      return (
        <div className="md-embed-text">
          {leading ? (
            <span className="md-embed-text-title md-embed-record-title">
              <span className="md-embed-record-icon">{leading}</span>
              <span className="line-clamp-2 break-words">{spec.label || data.title}</span>
            </span>
          ) : (
            <span className="md-embed-text-title">{spec.label || data.title}</span>
          )}
          <span className="md-embed-text-meta">{data.path}</span>
          {data.excerpt && <span className="md-embed-text-excerpt">{data.excerpt}</span>}
        </div>
      );
    }

    if (data?.kind === "pdf") {
      const doc = data.doc;
      const showCover = !pdfCoverFailed && doc.coverVersion > 0;
      return (
        <div className="md-embed-pdf-body">
          <div className="md-embed-cover">
            {showCover ? (
              <img
                src={pdfCoverUrl(doc.id, doc.coverVersion)}
                alt=""
                loading="lazy"
                draggable={false}
                onError={() => setPdfCoverFailed(true)}
              />
            ) : (
              <span className="md-embed-cover-empty">
                <BookOpen size={22} strokeWidth={1.4} />
              </span>
            )}
          </div>
          <div className="md-embed-pdf-meta">
            {leading ? (
              <span className="md-embed-pdf-title md-embed-record-title">
                <span className="md-embed-record-icon">{leading}</span>
                <span className="min-w-0 truncate">{spec.label || doc.title}</span>
              </span>
            ) : (
              <span className="md-embed-pdf-title">{spec.label || doc.title}</span>
            )}
            {doc.pageCount != null && (
              <span className="md-embed-pdf-sub">
                {labels.pageCount.replace("{count}", String(doc.pageCount))}
              </span>
            )}
            <span className="md-embed-pdf-path">{doc.relPath}</span>
          </div>
        </div>
      );
    }

    if (spec.kind === "canvas") {
      const canvas = data?.kind === "canvas" ? data.doc : null;
      const empty = canvas && canvas.nodes.length === 0 && canvas.groups.length === 0;
      const canvasTitle = spec.label || heading || (data?.kind === "canvas" ? data.title : "");
      return (
        <>
          {leading && canvasTitle && (
            <div className="md-embed-canvas-heading">
              <span className="md-embed-text-title md-embed-record-title">
                <span className="md-embed-record-icon">{leading}</span>
                <span className="line-clamp-2 break-words">{canvasTitle}</span>
              </span>
            </div>
          )}
          <div
            className="md-embed-visual"
            style={{ width: canvasWidth, height: canvasHeight, maxWidth: "100%" }}
          >
            {!canvas ? (
              <LoadingLine text={labels.loading} />
            ) : empty ? (
              <StateLine text={labels.emptyCanvas} />
            ) : insideBoard ? (
              miniature({ doc: canvas, corrupt: false })
            ) : (
              <Suspense fallback={<LoadingLine text={labels.loading} />}>
                <CanvasEmbedPreview doc={canvas} />
              </Suspense>
            )}
          </div>
          {spec.label && !leading && <span className="md-embed-caption">{spec.label}</span>}
        </>
      );
    }

    return <StateLine text={labels.missing} error />;
  })();

  return (
    <div ref={frameRef} className="md-embed-frame">
      <div className={`md-embed-card md-embed-card-${spec.kind} md-embed-${spec.kind}`}>
        {body}
        {canOpen && (
          <button
            type="button"
            className="md-embed-open-layer"
            aria-label={labels.open}
            data-tooltip={labels.open}
            onClick={(event) => {
              event.stopPropagation();
              onOpen();
            }}
            onMouseDown={(event) => event.preventDefault()}
            onDoubleClick={(event) => event.stopPropagation()}
          />
        )}
      </div>
    </div>
  );
}
