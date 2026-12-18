import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import Modal from "./Modal";
import Button from "./Button";
import TideLoader from "./TideLoader";
import { useElementSize } from "./useElementSize";
import { useImageZoom } from "../lib/useImageZoom";
import { useT } from "../i18n";

export interface ViewerImage {
  src: string;
  alt?: string;
}

export interface ImageViewerProps {
  open: boolean;
  images: ViewerImage[];
  /** Controlled index; single-image callers pass 0. */
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  /** Defaults to the shared "View image" label. */
  title?: string;
}

interface NaturalSize {
  width: number;
  height: number;
}

interface DragState {
  pointerId: number;
  lastX: number;
  lastY: number;
}

const KEY_PAN_STEP = 40;

/**
 * Shared image viewer: wheel zoom, drag to pan, double-click to toggle zoom,
 * keyboard pan, and previous/next for multi-image sets.
 *
 * It is a `Modal variant="media"` so Escape, focus trapping and layering stay
 * owned by `modalStack`; the picture itself is drawn on a full-bleed stage.
 */
export default function ImageViewer({
  open,
  images,
  index,
  onIndexChange,
  onClose,
  title,
}: ImageViewerProps) {
  const { t } = useT();
  const hintId = useId();
  // Callers collapse their index to 0 (or drop the image list) the moment they
  // close, but the dialog keeps rendering through its exit animation — so keep
  // showing whatever was last open instead of snapping to the first picture.
  const lastViewRef = useRef({ images, index });
  if (open) lastViewRef.current = { images, index };
  const view = open ? { images, index } : lastViewRef.current;

  // A fresh open starts fitted; closing must not disturb the picture that is
  // still fading out, so `open` feeds the reset key only on its rising edge.
  const openKeyRef = useRef(0);
  const wasOpenRef = useRef(open);
  if (open && !wasOpenRef.current) openKeyRef.current += 1;
  wasOpenRef.current = open;

  const total = view.images.length;
  const safeIndex = total === 0 ? 0 : Math.min(Math.max(view.index, 0), total - 1);
  const current = view.images[safeIndex];

  const [bindStageSize, size] = useElementSize<HTMLDivElement>();
  const stageElRef = useRef<HTMLDivElement | null>(null);
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);

  // Keyed by src so a source change can never reuse the previous picture's
  // dimensions (no reset effect, no one-frame fit against the old image).
  const [loaded, setLoaded] = useState<{ src: string } & NaturalSize | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const natural = loaded && loaded.src === current?.src ? loaded : null;
  const failed = failedSrc !== null && failedSrc === current?.src;

  const zoom = useImageZoom({
    viewport: size,
    image: natural,
    resetKey: `${current?.src ?? ""}#${safeIndex}#${openKeyRef.current}`,
  });

  const bindStage = useCallback(
    (element: HTMLDivElement | null) => {
      stageElRef.current = element;
      setStageEl(element);
      bindStageSize(element);
    },
    [bindStageSize],
  );

  // React's onWheel is passive, so zoom has to attach a native listener to be
  // able to preventDefault (page scroll / scroll chaining).
  const wheelRef = useRef(zoom.onWheel);
  wheelRef.current = zoom.onWheel;

  useEffect(() => {
    if (!stageEl) return;
    const handle = (event: WheelEvent) =>
      wheelRef.current(event, stageEl.getBoundingClientRect());
    stageEl.addEventListener("wheel", handle, { passive: false });
    return () => stageEl.removeEventListener("wheel", handle);
  }, [stageEl]);

  const go = useCallback(
    (delta: number) => {
      if (total <= 1) return;
      onIndexChange((safeIndex + delta + total) % total);
    },
    [onIndexChange, safeIndex, total],
  );

  const dragRef = useRef<DragState | null>(null);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if ((event.target as Element).closest("button")) return;
    if (!zoom.isZoomed) return;
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      lastX: event.clientX,
      lastY: event.clientY,
    };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.lastX;
    const dy = event.clientY - drag.lastY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    if (dx !== 0 || dy !== 0) zoom.panBy(dx, dy);
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const onDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest("button")) return;
    const rect = event.currentTarget.getBoundingClientRect();
    zoom.toggleZoom({ x: event.clientX - rect.left, y: event.clientY - rect.top });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoom.zoomBy(1.25);
      return;
    }
    if (event.key === "-") {
      event.preventDefault();
      zoom.zoomBy(1 / 1.25);
      return;
    }
    if (event.key === "0") {
      event.preventDefault();
      zoom.reset();
      return;
    }
    if (!event.key.startsWith("Arrow")) return;
    event.preventDefault();
    if (zoom.isZoomed) {
      // Scroll semantics: the arrow reveals that side of the picture, so the
      // image itself moves the opposite way.
      if (event.key === "ArrowLeft") zoom.panBy(KEY_PAN_STEP, 0);
      if (event.key === "ArrowRight") zoom.panBy(-KEY_PAN_STEP, 0);
      if (event.key === "ArrowUp") zoom.panBy(0, KEY_PAN_STEP);
      if (event.key === "ArrowDown") zoom.panBy(0, -KEY_PAN_STEP);
      return;
    }
    if (event.key === "ArrowLeft") go(-1);
    if (event.key === "ArrowRight") go(1);
  };

  if (!current) return null;

  const showNav = total > 1;
  // `.theme-hover` (added by ghost Buttons) forces `position: relative`, so the
  // floating chrome lives on a wrapper instead of the Button itself.
  const navClass =
    "absolute top-1/2 z-10 -translate-y-1/2 rounded-control border border-line bg-surface/90 shadow-popover backdrop-blur";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title ?? t["imageViewer.title"]}
      variant="media"
      scrollFade={false}
      initialFocusRef={stageElRef}
    >
      <div className="relative flex h-full min-h-0 flex-col bg-base">
        <div
          ref={bindStage}
          role="region"
          aria-label={t["imageViewer.stage"]}
          aria-describedby={hintId}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onDoubleClick={onDoubleClick}
          onKeyDown={onKeyDown}
          onDragStart={(event) => event.preventDefault()}
          className={`relative min-h-0 flex-1 touch-none select-none overflow-hidden focus:outline-none ${
            zoom.isZoomed ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"
          }`}
        >
          <img
            src={current.src}
            alt={current.alt ?? ""}
            draggable={false}
            onLoad={(event) =>
              setLoaded({
                src: current.src,
                width: event.currentTarget.naturalWidth,
                height: event.currentTarget.naturalHeight,
              })
            }
            onError={() => setFailedSrc(current.src)}
            style={zoom.style}
            className={`absolute left-1/2 top-1/2 max-h-none max-w-none transition-opacity will-change-transform ${
              natural ? "opacity-100" : "opacity-0"
            }`}
          />

          {!natural && !failed && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-muted">
              <TideLoader />
            </div>
          )}
          {failed && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-caption text-muted">
              {t["imageViewer.loadFailed"]}
            </div>
          )}

          {showNav && (
            <>
              <div className={`${navClass} left-3`}>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  title={t["imageViewer.previous"]}
                  aria-label={t["imageViewer.previous"]}
                  onPointerDown={(event) => event.stopPropagation()}
                  onDoubleClick={(event) => event.stopPropagation()}
                  onClick={() => go(-1)}
                >
                  <ChevronLeft size={18} />
                </Button>
              </div>
              <div className={`${navClass} right-3`}>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  title={t["imageViewer.next"]}
                  aria-label={t["imageViewer.next"]}
                  onPointerDown={(event) => event.stopPropagation()}
                  onDoubleClick={(event) => event.stopPropagation()}
                  onClick={() => go(1)}
                >
                  <ChevronRight size={18} />
                </Button>
              </div>
            </>
          )}

          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
            <div
              data-glass-surface
              className="pointer-events-auto flex items-center gap-1 rounded-control border border-line bg-surface px-1.5 py-1 shadow-popover"
              onPointerDown={(event) => event.stopPropagation()}
              onDoubleClick={(event) => event.stopPropagation()}
            >
              <Button
                variant="ghost"
                size="icon-sm"
                title={t["imageViewer.zoomOut"]}
                aria-label={t["imageViewer.zoomOut"]}
                onClick={() => zoom.zoomBy(1 / 1.25)}
              >
                <ZoomOut size={16} />
              </Button>
              <span className="min-w-12 text-center text-caption tabular-nums text-secondary">
                {zoom.percent}%
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                title={t["imageViewer.zoomIn"]}
                aria-label={t["imageViewer.zoomIn"]}
                onClick={() => zoom.zoomBy(1.25)}
              >
                <ZoomIn size={16} />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                title={t["imageViewer.reset"]}
                aria-label={t["imageViewer.reset"]}
                onClick={zoom.reset}
              >
                <Maximize2 size={16} />
              </Button>
              {showNav && (
                <span
                  aria-live="polite"
                  aria-atomic="true"
                  className="ml-1 min-w-10 text-center text-caption tabular-nums text-secondary"
                >
                  {t["imageViewer.counter"]
                    .replace("{current}", String(safeIndex + 1))
                    .replace("{total}", String(total))}
                </span>
              )}
            </div>
          </div>

          <span id={hintId} className="sr-only">
            {t["imageViewer.hint"]}
          </span>
        </div>
      </div>
    </Modal>
  );
}
