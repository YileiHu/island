import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useT } from "../../i18n";
import DataIssueIndicator from "../DataIssueIndicator";
import { LoadingFade, Tide } from "../TideLoader";
import { useDelayedLoading } from "../../lib/useTidePhase";
import styles from "./PdfReader.module.css";

interface Props {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  width: number;
  active: boolean;
  onRendered: () => void;
  onReady?: () => void;
  initialRatio: number;
  rememberRatio: (page: number, ratio: number) => void;
}

function PdfPage({ pdf, pageNumber, width, active, initialRatio, rememberRatio, onRendered, onReady }: Props) {
  const { t } = useT();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [near, setNear] = useState(!!onReady);
  const [ratio, setRatio] = useState(initialRatio);
  const [rendered, setRendered] = useState(false);
  const [error, setError] = useState(false);
  const showSail = useDelayedLoading(active && near && !rendered && !error && !onReady);
  useLayoutEffect(() => {
    if (rendered || error) onReady?.();
  }, [rendered, error, onReady]);

  // Only the visible tab observes/renders pages; background tabs release their
  // canvases while keeping scroll offset and layout.
  useEffect(() => {
    if (!active) {
      setNear(false);
      return;
    }
    const el = hostRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => setNear(entries.some((entry) => entry.isIntersecting)),
      { rootMargin: "800px 0px", scrollMargin: "800px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [active]);

  // A restored page may mount before the observer delivers its first entry.
  const shouldRender = active && (near || !!onReady);
  useEffect(() => {
    if (!shouldRender) {
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      setRendered(false);
      return;
    }
    let cancelled = false;
    let task: RenderTask | null = null;
    const canvas = canvasRef.current;
    if (!canvas) return;
    setRendered(false);
    setError(false);
    void (async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        setRatio(base.height / base.width);
        rememberRatio(pageNumber, base.height / base.width);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: (width / base.width) * dpr });
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        task = page.render({ canvas, viewport });
        await task.promise;
        if (!cancelled) {
          setRendered(true);
          onRendered();
          setError(false);
        }
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
      try { task?.cancel(); } catch { /* already finished */ }
      canvas.width = canvas.height = 0;
    };
  }, [shouldRender, pageNumber, pdf, width, onRendered, rememberRatio]);

  return (
    <div
      ref={hostRef}
      className={`${styles.sheet} relative scroll-mt-6 bg-elevated`}
      style={{ width, height: width * ratio }}
    >
      <LoadingFade className="size-full" contentClassName="size-full" pending={!rendered && !error}
        placeholder={showSail ? <div className="flex size-full items-center justify-center"><Tide width={21} /></div> : null}>
        {active && near && error && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 overflow-hidden px-1">
            <DataIssueIndicator reason="unreadable" iconOnly />
            <span className={width < 120 ? "sr-only" : "text-caption text-secondary text-center"}>
              {t["pdf.reader.pageError"].replace("{page}", String(pageNumber))}
            </span>
          </div>
        )}
        <canvas ref={canvasRef} className="block size-full" />
      </LoadingFade>
      {/* The page number sits entirely in ROW_GAP, outside the measured canvas. */}
      {width >= 56 && (
        <span aria-hidden className={`${styles.folio} pointer-events-none absolute inset-x-0 top-full flex h-6 select-none items-center justify-center gap-2 text-meta tabular-nums text-secondary`}>
          {pageNumber}
        </span>
      )}
    </div>
  );
}

export default memo(PdfPage);
