import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useMediaControls, useMediaFullscreen, type MediaScreen } from "../lib/useMediaViewer";
import type { MenuItem } from "./ContextMenu";
import { menuIcon } from "../lib/objectLinks";
import { Maximize, Minimize, RotateCw, RotateCcw, Square, Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import MediaViewerStage, { MediaLoadError } from "./MediaViewerStage";
import Modal from "./Modal";
import Button from "./Button";
import { LoadingSurface } from "./TideLoader";
import { useElementSize } from "./useElementSize";
import { useImageZoom } from "../lib/useImageZoom";
import { shortcutTitle } from "../lib/useShortcuts";
import { useT } from "../i18n";

export interface ViewerImage {
  src: string;
  alt?: string;
}

export interface ImageViewerProps {
  open: boolean;
  images: ViewerImage[];
  /** A paged caller supplies only the loaded window, with a global controlled index. */
  sequence?: { start: number; total: number };
  /** Controlled index; single-image callers pass 0. */
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  /** Defaults to the shared "View image" label. */
  title?: string;
  /** GalleryViewer owns the dialog and retains the outgoing stage until ready. */
  screen?: MediaScreen;
  active?: boolean;
  menuItems?: MenuItem[];
  onStageReady?: () => void;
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
  sequence,
  index,
  onIndexChange,
  onClose,
  title,
  screen, active = true, menuItems,
  onStageReady,
}: ImageViewerProps) {
  const { t } = useT();
  const hintId = useId();
  // Callers collapse their index to 0 (or drop the image list) the moment they
  // close, but the dialog keeps rendering through its exit animation — so keep
  // showing whatever was last open instead of snapping to the first picture.
  const lastViewRef = useRef({ images, index, sequence });
  if (open) lastViewRef.current = { images, index, sequence };
  const view = open ? { images, index, sequence } : lastViewRef.current;

  // A fresh open starts fitted; closing must not disturb the picture that is
  // still fading out, so `open` feeds the reset key only on its rising edge.
  const openKeyRef = useRef(0);
  const wasOpenRef = useRef(open);
  if (open && !wasOpenRef.current) openKeyRef.current += 1;
  wasOpenRef.current = open;

  const total = view.sequence?.total ?? view.images.length;
  const safeIndex = total === 0 ? 0 : Math.min(Math.max(view.index, 0), total - 1);
  const current = view.images[safeIndex - (view.sequence?.start ?? 0)];

  const [bindStageSize, size] = useElementSize<HTMLDivElement>({ measureOnMount: !!onStageReady });
  const stageElRef = useRef<HTMLDivElement | null>(null);
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);

  // Keyed by src so a source change can never reuse the previous picture's
  // dimensions (no reset effect, no one-frame fit against the old image).
  const [result, setResult] = useState<{ src: string; size: NaturalSize | null }>();
  const currentResult = result?.src === current?.src ? result : undefined;
  const natural = currentResult?.size ?? null;
  const failed = currentResult?.size === null;

  useLayoutEffect(() => {
    if (failed || (natural && size.width && size.height)) onStageReady?.();
  }, [natural, failed, size, onStageReady]);

  const local = useMediaFullscreen(!screen && open);
  const display = screen ?? local;
  const key = `${current?.src ?? ""}#${safeIndex}#${openKeyRef.current}`;
  const controls = useMediaControls(stageElRef, display, display.fullscreen, active && open, key, menuItems);
  const [angle, setAngle] = useState(0);
  useLayoutEffect(() => setAngle(0), [key]);
  const rotate = (delta: number) => setAngle(value => (value + delta + 360) % 360);
  const zoom = useImageZoom({
    viewport: size,
    image: natural && angle % 180 ? { width: natural.height, height: natural.width } : natural,
    resetKey: key + "#" + angle,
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
    if (event.button !== 0 || controls.menuOpen) return;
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
    if (event.key === "Escape" && display.fullscreen && !controls.menuOpen) {
      event.preventDefault();
      void display.toggleFullscreen();
      return;
    }
    if (controls.menuOpen || event.metaKey || event.ctrlKey || event.altKey) return;
    controls.reveal();
    if (event.key.toLowerCase() === "f" || event.key === "1" || event.key.toLowerCase() === "r") {
      event.preventDefault();
      if (event.repeat) return;
      if (event.key === "1") zoom.actualSize();
      else if (event.key.toLowerCase() === "r") rotate(event.shiftKey ? -90 : 90);
      else void display.toggleFullscreen();
      return;
    }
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
    if (event.key === "PageUp" || event.key === "PageDown") {
      event.preventDefault();
      go(event.key === "PageUp" ? -1 : 1);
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

  const stage = (
    <div ref={local.frame} className="relative flex h-full min-h-0 flex-col bg-base">
      <div
        ref={bindStage}
        role="region"
        aria-label={t["imageViewer.stage"]}
        aria-describedby={hintId}
        tabIndex={0}
        onContextMenu={controls.onContextMenu}
        onPointerMoveCapture={controls.reveal}
        onPointerDownCapture={controls.reveal}
        onFocus={controls.reveal}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={onDoubleClick}
        onKeyDown={onKeyDown}
        onDragStart={(event) => event.preventDefault()}
        className={`relative min-h-0 flex-1 touch-none select-none overflow-hidden focus:outline-none ${
          controls.hide ? "cursor-none" : failed ? "cursor-default" : zoom.isZoomed ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"
        }`}
      >
        <LoadingSurface className="size-full" pending={!onStageReady && !natural && !failed}>
          <img
            src={current.src}
            alt={current.alt ?? ""}
            draggable={false}
            onLoad={(event) =>
              setResult({
                src: current.src,
                size: { width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight },
              })
            }
            onError={() => setResult({ src: current.src, size: null })}
            style={{ ...zoom.style, width: natural?.width, height: natural?.height,
              transform: `${zoom.style.transform} rotate(${angle}deg)` }}
            className={`absolute left-1/2 top-1/2 max-h-none max-w-none will-change-transform ${
              natural ? "opacity-100" : "opacity-0"
            }`}
          />

          {failed && <MediaLoadError message={t["imageViewer.loadFailed"]} />}
        </LoadingSurface>

        {controls.menu([
          { label: t["media.actual"], icon: menuIcon(Square), shortcut: "1", onClick: zoom.actualSize },
          { label: t["imageViewer.reset"], icon: menuIcon(Maximize2), shortcut: "0", onClick: zoom.reset },
          { label: t["media.clockwise"], icon: menuIcon(RotateCw), shortcut: "R", onClick: () => rotate(90) },
          { label: t["media.counterclockwise"], icon: menuIcon(RotateCcw), shortcut: "Shift+R", onClick: () => rotate(-90) },
        ])}
        <MediaViewerStage hidden={controls.hide} index={safeIndex} total={total} go={go} caption={screen ? title : undefined}>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!natural || zoom.scale <= zoom.minScale}
            title={shortcutTitle(t["imageViewer.zoomOut"], "−")}
            aria-label={t["imageViewer.zoomOut"]}
            onClick={() => zoom.zoomBy(1 / 1.25)}
          >
            <ZoomOut size={16} />
          </Button>
          <span className="min-w-12 text-center text-control font-medium tabular-nums text-primary">
            {zoom.percent}%
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!natural || zoom.scale >= zoom.maxScale}
            title={shortcutTitle(t["imageViewer.zoomIn"], "+")}
            aria-label={t["imageViewer.zoomIn"]}
            onClick={() => zoom.zoomBy(1.25)}
          >
            <ZoomIn size={16} />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title={shortcutTitle(t["imageViewer.reset"], "0")}
            aria-label={t["imageViewer.reset"]}
            onClick={zoom.reset}
          >
            <Maximize2 size={16} />
          </Button>
          <Button variant="ghost" size="icon-sm" title={shortcutTitle(t["media.actual"], "1")} aria-label={t["media.actual"]}
            onClick={zoom.actualSize}>1:1</Button>
          <Button variant="ghost" size="icon-sm" title={shortcutTitle(t["media.clockwise"], "R")} aria-label={t["media.clockwise"]}
            onClick={() => rotate(90)}><RotateCw size={16} /></Button>
          <Button variant="ghost" size="icon-sm" title={shortcutTitle(controls.screenLabel, "F")} aria-label={controls.screenLabel}
            onClick={display.toggleFullscreen}>{display.fullscreen ? <Minimize size={16} /> : <Maximize size={16} />}</Button>
        </MediaViewerStage>

        <span id={hintId} className="sr-only">
          {t["imageViewer.hint"]}
        </span>
      </div>
    </div>
  );
  if (onStageReady) return stage;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title ?? t["imageViewer.title"]}
      variant="media"
      closeOnEscape={!local.fullscreen}
      initialFocusRef={stageElRef}
    >
      {stage}
    </Modal>
  );
}
