import {
  lazy, Suspense, useEffect, useRef, useState,
  type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref,
} from "react";
import type { Translation } from "../../i18n/zh";
import { BookOpen } from "lucide-react";
import Button from "../Button";
import Input from "../Input";
import { Tide } from "../TideLoader";
import { miniature } from "../CanvasMiniature";
import type { ImageSize } from "../editor/imageSize";
import { imagePlaceholder, observeNoteImage, supportsPreview } from "../../lib/noteImage";
import { assetSrc } from "../editor/assetUrl";
import { pdfCoverUrl } from "../pdf/types";
import {
  EMBED_SIZE_MAX,
  IMAGE_WIDTH_MIN,
  IMAGE_WIDTH_STEP,
  clampEmbedSize,
  clampImageSize,
  linkCardText,
  CANVAS_PREVIEW_RATIO,
  snapImageWidth,
  type EmbedSpec,
  type ImageAlign,
} from "./model";
import type { EmbedLoadResult } from "./loader";
import type { AssetContext } from "../editor/assetUrl";
import type { ObjectKind } from "../../shared/models";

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
  spec: Omit<EmbedSpec, "kind"> & { kind: EmbedSpec["kind"] | "canvas" | "pdf" };
  ctx?: AssetContext;
  /** An already authorised thumbnail, never resolved as a vault file. */
  photo?: { src: string; alt: string; loaded: (img: HTMLImageElement) => void; failed: () => void };
  /** Object references resolve by ID and must never fall back to a path lookup. */
  resolved?: EmbedLoadResult;
  editable: boolean;
  labels: EmbedLabels;
  onOpen: () => void;
  /** Clicking an image opens the shared viewer instead of the embed target. */
  onOpenImage?: (image: HTMLImageElement) => void;
  onSizeCommit?: (size: ImageSize | null) => void;
  onLabelCommit?: (label: string) => void;
  /** Object type and icon supplied by the host. */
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

export function LoadingLine({ text }: { text: string }) {
  return (
    <div className="md-embed-state">
      <Tide width={21} />
      <span>{text}</span>
    </div>
  );
}

function OpenLayer({ label, title, open }: { label: string; title?: string; open: () => void }) {
  return <Button type="button" variant="plain" size="xs" className="md-embed-open-layer"
    aria-label={label} title={title} data-tooltip-plain=""
    onClick={event => { event.stopPropagation(); open(); }}
    onMouseDown={event => event.preventDefault()}
    onDoubleClick={event => event.stopPropagation()} />;
}

// The frame owns selection, the card clips content. A board node handles its
// own gestures and must not install another opener inside a note's preview.
export function EmbedFrame({ ref, kind, width, openLabel, title, onOpen, children }: {
  ref?: Ref<HTMLDivElement>;
  kind: ObjectKind | EmbedSpec["kind"];
  width?: number;
  openLabel: string;
  title?: string;
  onOpen?: () => void;
  children: ReactNode;
}) {
  return (
    <div ref={ref} className="md-embed-frame">
      <div className={`md-embed-card md-embed-card-${kind} md-embed-${kind}`} style={{ width }}>
        {children}
        {onOpen && <OpenLayer label={[openLabel, title].filter(Boolean).join(" ")}
          title={title ?? (kind === "media" ? undefined : openLabel)} open={onOpen} />}
      </div>
    </div>
  );
}

// Neither a shrink-wrapped inline host nor the window tracks the usable column.
const imageColumn = (card: HTMLElement) => card.closest<HTMLElement>(".cm-md-embed-preview, .cm-line");

function availableWidth(card: HTMLElement | null): number {
  if (!card) return IMAGE_WIDTH_MIN;
  const area = imageColumn(card);
  return Math.max(IMAGE_WIDTH_MIN, area?.clientWidth ?? card.clientWidth);
}

export default function EmbedCard({
  spec,
  ctx,
  photo,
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
  const [maxWidth, setMaxWidth] = useState(IMAGE_WIDTH_MIN);
  const [shownWidth, setShownWidth] = useState(IMAGE_WIDTH_MIN);
  const stopDrag = useRef<() => void>(undefined);
  const canHandle = editable && isImage && !imgFailed && Boolean(onSizeCommit);
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const captionRef = useRef<HTMLInputElement>(null);
  const imageSrc = photo?.src ?? (isImage && ctx ? assetSrc(spec.target, ctx) : "");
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

  useEffect(() => {
    const frame = frameRef.current;
    const img = imgRef.current;
    if (!frame || !img || !canHandle) return;
    const measure = () => {
      setMaxWidth(availableWidth(frame));
      setShownWidth(Math.max(IMAGE_WIDTH_MIN, img.offsetWidth));
    };
    const observer = new ResizeObserver(measure);
    const column = imageColumn(frame);
    if (column) observer.observe(column);
    observer.observe(img);
    measure();
    return () => {
      observer.disconnect();
      stopDrag.current?.();
    };
  }, [canHandle]);

  useEffect(() => {
    setImgFailed(false);
    setPdfCoverFailed(false);
  }, [spec.target]);

  const data = result?.status === "ready" ? result.data : null;

  const link = spec.kind === "link" ? linkCardText(spec.target, spec.label) : null;
  const canOpen = !insideBoard && (!!link || !!data);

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
    if (event.button !== 0 || stopDrag.current || !onSizeCommit || !frame || !img) return;
    event.preventDefault();
    event.stopPropagation();
    const startWidth = img.getBoundingClientRect().width;
    const limit = availableWidth(frame);
    const startX = event.clientX;
    const factor = align === "center" ? 2 : 1;
    const direction = side === "left" ? -1 : 1;
    const handle = event.currentTarget;
    let next = Math.round(startWidth);
    const { pointerId } = event;
    const cursor = document.body.style.cursor;
    handle.setPointerCapture(pointerId);
    frame.classList.add("is-resizing");
    document.body.style.cursor = "ew-resize";
    setDragWidth(next);
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      const raw = startWidth + (moveEvent.clientX - startX) * direction * factor;
      next = snapImageWidth(raw, limit);
      setDragWidth(next);
    };
    const settle = () => {
      frame.classList.remove("is-resizing");
      setDragWidth((current) => (current === next ? null : current));
    };
    const cleanup = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("pointercancel", finish);
      handle.removeEventListener("lostpointercapture", finish);
      window.removeEventListener("keydown", escape, true);
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      document.body.style.cursor = cursor;
      stopDrag.current = undefined;
    };
    const escape = (key: KeyboardEvent) => {
      if (key.key !== "Escape") return;
      key.preventDefault();
      key.stopPropagation();
      cleanup();
      settle();
    };
    const finish = (end: PointerEvent) => {
      if (end.pointerId !== pointerId) return;
      cleanup();
      if (end.type !== "pointerup" || Math.abs(next - startWidth) < 2) {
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
    handle.addEventListener("lostpointercapture", finish);
    window.addEventListener("keydown", escape, true);
    stopDrag.current = cleanup;
  };

  const onHandleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>, side: "left" | "right") => {
    if (!onSizeCommit) return;
    const current = imgRef.current?.offsetWidth || shownWidth;
    const limit = availableWidth(frameRef.current);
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
              alt={photo?.alt ?? spec.label ?? ""}
              style={imageStyle}
              loading={deferred ? "eager" : "lazy"}
              draggable={false}
              className={onOpenImage || photo ? "cursor-zoom-in" : undefined}
              onClick={
                onOpenImage
                  ? (event) => {
                    // Keep the click off the card / block-activation handlers.
                    event.stopPropagation();
                    onOpenImage(event.currentTarget);
                  }
                  : undefined
              }
              onLoad={photo ? event => photo.loaded(event.currentTarget) : undefined}
              onError={photo ? photo.failed : () => setImgFailed(true)}
            />
            {photo && <OpenLayer label={`${labels.open} ${photo.alt}`} open={onOpen} />}
            {canHandle && (["left", "right"] as const).map(side => side !== align && (
              <div key={side} className={`md-embed-handle is-${side}`}
                role="slider" tabIndex={0} aria-orientation="horizontal"
                aria-label={labels.widthHandle ?? labels.size}
                aria-valuemin={IMAGE_WIDTH_MIN}
                aria-valuemax={maxWidth}
                aria-valuenow={Math.min(maxWidth, dragWidth ?? shownWidth)}
                onPointerDown={event => startResize(event, side)}
                onKeyDown={event => onHandleKeyDown(event, side)}
              />
            ))}
            {dragWidth != null && <span className="md-embed-size-badge">{dragWidth}px</span>}
          </span>
          {captionEditing && onLabelCommit ? (
            <Input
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
          ) : spec.label && onLabelCommit ? (
            <Button type="button" variant="plain" size="xs" className="md-embed-caption"
              title={labels.caption} onMouseDown={event => event.stopPropagation()}
              onClick={event => { event.stopPropagation(); setCaptionEditing(true); }}>
              {spec.label}
            </Button>
          ) : photo && spec.label ? <span className="md-embed-caption">{spec.label}</span> : null}
        </>
      );
    }

    if (link) {
      return (
        <div className="md-embed-link-body">
          <span className="md-embed-link-label">{link.title}</span>
          {link.detail && <span className="md-embed-link-domain">{link.detail}</span>}
        </div>
      );
    }

    if ((!result || result.status === "loading") && spec.kind !== "canvas") {
      return <LoadingLine text={labels.loading} />;
    }
    if (result?.status === "error") return <StateLine text={labels.unreadable ?? labels.imageFailed} error />;
    if (result?.status === "missing") return <StateLine text={labels.missing} error />;
    if (result?.status === "corrupt") return <StateLine text={result.unsupported ? labels.unsupported ?? labels.corrupt : labels.corrupt} error />;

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
            <span className="md-embed-record-title">
              {leading}
              {doc.pageCount != null && (
                <span className="md-embed-pdf-sub">
                  {labels.pageCount.replace("{count}", String(doc.pageCount))}
                </span>
              )}
            </span>
            <span className="md-embed-text-title">{spec.label || doc.title}</span>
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
              {leading}
              <span className="md-embed-text-title">{canvasTitle}</span>
            </div>
          )}
          <div
            className="md-embed-visual"
            style={{ aspectRatio: `${canvasWidth} / ${canvasHeight}` }}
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
    <EmbedFrame ref={frameRef} kind={spec.kind} width={spec.kind === "canvas" ? canvasWidth : undefined}
      openLabel={labels.open} title={heading || (link && [link.title, link.detail].filter(Boolean).join(" · ")) || undefined}
      onOpen={canOpen ? onOpen : undefined}>
      {body}
    </EmbedFrame>
  );
}
