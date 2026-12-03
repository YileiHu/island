import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";

export interface ImageZoomSize {
  width: number;
  height: number;
}

export interface ImageZoomOptions {
  /** Stage size in CSS px; zero while the stage has not been measured yet. */
  viewport: ImageZoomSize;
  /** Natural pixel size of the loaded image; null until `load` fires. */
  image: ImageZoomSize | null;
  /** Changing this (src / index / open) snaps the view back to fit. */
  resetKey: string;
}

export interface ImageZoomAnchor {
  x: number;
  y: number;
}

/** Zoom is expressed against the natural pixels: 1 = 100% of the file. */
const FIT_EPSILON = 0.001;
const MIN_FIT_FACTOR = 0.5;
const MAX_FIT_FACTOR = 4;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Pan/zoom state for a single image on a fixed-size stage.
 *
 * `scale` is the raw zoom factor, `tx`/`ty` are the offsets of the image centre
 * from the stage centre. Zooming keeps the point under the cursor fixed, and
 * panning is clamped so the picture never detaches from the stage edges.
 */
export function useImageZoom({ viewport, image, resetKey }: ImageZoomOptions) {
  const vw = viewport.width;
  const vh = viewport.height;
  const nw = image?.width ?? 0;
  const nh = image?.height ?? 0;
  const ready = nw > 0 && nh > 0 && vw > 0 && vh > 0;

  const fitScale = useMemo(() => {
    if (!ready) return 1;
    // Never blow a small image up on open; it fits at 1:1 at most.
    return Math.min(vw / nw, vh / nh, 1);
  }, [ready, vw, vh, nw, nh]);

  const minScale = fitScale * MIN_FIT_FACTOR;
  const maxScale = Math.max(1, fitScale * MAX_FIT_FACTOR);

  const [view, setView] = useState({ scale: fitScale, tx: 0, ty: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;

  // Wheel deltas are accumulated per animation frame: trackpads emit far more
  // events than the screen can paint, and one commit per frame is both cheaper
  // and steadier than re-rendering for every event.
  const pendingWheelRef = useRef<{ logFactor: number; anchor: ImageZoomAnchor } | null>(null);
  const frameRef = useRef<number | null>(null);

  const cancelPendingWheel = useCallback(() => {
    pendingWheelRef.current = null;
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
  }, []);

  useEffect(() => cancelPendingWheel, [cancelPendingWheel]);

  const clampPan = useCallback(
    (scale: number, tx: number, ty: number) => {
      if (!ready) return { tx: 0, ty: 0 };
      const maxTx = Math.max(0, (nw * scale - vw) / 2);
      const maxTy = Math.max(0, (nh * scale - vh) / 2);
      return { tx: clamp(tx, -maxTx, maxTx), ty: clamp(ty, -maxTy, maxTy) };
    },
    [ready, nw, nh, vw, vh],
  );

  const commit = useCallback(
    (scale: number, tx: number, ty: number) => {
      const next = clamp(scale, minScale, maxScale);
      const pan = clampPan(next, tx, ty);
      setView((current) =>
        current.scale === next && current.tx === pan.tx && current.ty === pan.ty
          ? current
          : { scale: next, tx: pan.tx, ty: pan.ty },
      );
    },
    [clampPan, minScale, maxScale],
  );

  // A new image always opens fitted; a stage resize keeps the current zoom
  // unless the view was still at fit, in which case it re-fits.
  const lastFitRef = useRef(fitScale);
  const lastKeyRef = useRef(resetKey);

  useLayoutEffect(() => {
    if (lastKeyRef.current !== resetKey) {
      lastKeyRef.current = resetKey;
      lastFitRef.current = fitScale;
      // A queued wheel tick must not land on the new picture.
      cancelPendingWheel();
      setView({ scale: fitScale, tx: 0, ty: 0 });
      return;
    }
    const previousFit = lastFitRef.current;
    if (Math.abs(previousFit - fitScale) <= FIT_EPSILON) return;
    lastFitRef.current = fitScale;
    setView((current) => {
      if (current.scale <= previousFit + FIT_EPSILON) {
        return { scale: fitScale, tx: 0, ty: 0 };
      }
      const pan = clampPan(current.scale, current.tx, current.ty);
      return { scale: current.scale, tx: pan.tx, ty: pan.ty };
    });
  }, [resetKey, fitScale, clampPan, cancelPendingWheel]);

  const zoomTo = useCallback(
    (nextScale: number, anchor?: ImageZoomAnchor) => {
      const from = viewRef.current;
      if (from.scale <= 0) return;
      const scale = clamp(nextScale, minScale, maxScale);
      if (Math.abs(scale - from.scale) < FIT_EPSILON) return;
      const ax = anchor?.x ?? vw / 2;
      const ay = anchor?.y ?? vh / 2;
      // Image-space point under the anchor, kept under the anchor after zooming.
      const ix = (ax - vw / 2 - from.tx) / from.scale;
      const iy = (ay - vh / 2 - from.ty) / from.scale;
      commit(scale, ax - vw / 2 - ix * scale, ay - vh / 2 - iy * scale);
    },
    [commit, minScale, maxScale, vw, vh],
  );

  const zoomBy = useCallback(
    (factor: number, anchor?: ImageZoomAnchor) => {
      zoomTo(viewRef.current.scale * factor, anchor);
    },
    [zoomTo],
  );

  const reset = useCallback(() => commit(fitScale, 0, 0), [commit, fitScale]);

  const toggleZoom = useCallback(
    (anchor: ImageZoomAnchor) => {
      if (viewRef.current.scale > fitScale + FIT_EPSILON) reset();
      else zoomTo(Math.min(maxScale, fitScale * 2.5), anchor);
    },
    [fitScale, maxScale, reset, zoomTo],
  );

  const panBy = useCallback(
    (dx: number, dy: number) => {
      const current = viewRef.current;
      commit(current.scale, current.tx + dx, current.ty + dy);
    },
    [commit],
  );

  /**
   * Must be attached with a native `addEventListener("wheel", …, { passive: false })`:
   * React's `onWheel` is passive and cannot prevent the page from scrolling.
   * Deltas are queued and applied once per frame.
   */
  const onWheel = useCallback(
    (event: WheelEvent, rect: DOMRect) => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? vh : 1;
      const delta = event.deltaY * unit;
      if (delta === 0) return;
      // Trackpad pinch arrives as ctrl+wheel with much smaller deltas.
      const sensitivity = event.ctrlKey ? 0.01 : 0.0015;
      const previous = pendingWheelRef.current;
      pendingWheelRef.current = {
        // Log-space so mixed sensitivities in one frame still compose correctly.
        logFactor: (previous?.logFactor ?? 0) - delta * sensitivity,
        anchor: { x: event.clientX - rect.left, y: event.clientY - rect.top },
      };
      if (frameRef.current !== null) return;
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        const pending = pendingWheelRef.current;
        pendingWheelRef.current = null;
        if (!pending) return;
        const factor = Math.exp(pending.logFactor);
        if (!Number.isFinite(factor) || Math.abs(factor - 1) < 1e-6) return;
        zoomTo(viewRef.current.scale * factor, pending.anchor);
      });
    },
    [vh, zoomTo],
  );

  const style = useMemo<CSSProperties>(
    () => ({
      width: nw || undefined,
      height: nh || undefined,
      transform: `translate(-50%, -50%) translate(${view.tx}px, ${view.ty}px) scale(${view.scale})`,
    }),
    [nw, nh, view.tx, view.ty, view.scale],
  );

  return {
    scale: view.scale,
    fitScale,
    minScale,
    maxScale,
    isZoomed: view.scale > fitScale + FIT_EPSILON,
    /** 100% means "fits the stage", matching what the user sees on open. */
    percent: Math.round((view.scale / (fitScale || 1)) * 100),
    style,
    zoomTo,
    zoomBy,
    reset,
    toggleZoom,
    panBy,
    onWheel,
  };
}
