import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useEffect, useMemo, useRef, useState, useLayoutEffect } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  FolderOpen,
  Maximize2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import DataIssueIndicator from "../DataIssueIndicator";
import { useT } from "../../i18n";
import { shortcutTitle } from "../../lib/useShortcuts";
import { useSettings } from "../../lib/settings";
import { useToolbarContribution, type ToolbarContribution } from "../toolbar/ToolbarProvider";
import Button from "../Button";
import { ToolbarFileActions, ToolbarGroup, ToolbarSplitButton } from "../ToolbarControls";
import NumericInput from "../NumericInput";
import { Slider } from "../Slider";
import { getReaderState, saveReaderState } from "../../lib/pdfReaderState";
import EmptyState from "../EmptyState";
import desk from "../Desk.module.css";
import { PendingContent } from "../TideLoader";
import OutlineCard from "../editor/OutlineCard";
import { startLoad } from "../../lib/loadTiming";
import { acquirePdf } from "./pdfjs";
import PdfPage from "./PdfPage";
import styles from "./PdfReader.module.css";
import { loadPdfOutline, type PdfOutlineEntry } from "./pdfOutline";
import type { PdfDocument } from "./types";

interface Props {
  doc: PdfDocument;
  active: boolean;
  focused: boolean;
  toolbarScope: string;
  splitOpen: boolean;
  onToggleSplit: () => void;
  toolbarTitle: React.ReactNode;
  onClose: () => void;
  onShowInFolder: () => void;
}

const ROW_GAP = 24;
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 2;
const ZOOM_STEP_PERCENT = 10;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100));
}

// Keep the current page independent of the draft so typing cannot move the
// outline highlight or change the enabled state of the navigation buttons.
function PagePosition({ page, total, jump }: { page: number; total: number; jump: (page: number) => void }) {
  const { t } = useT();
  const [draft, setDraft] = useState<string | null>(null);
  const cancel = useRef(false);
  return (
    <div className="flex items-center gap-1.5 text-control tabular-nums">
      <NumericInput
        value={draft ?? String(page)}
        onChange={setDraft}
        disabled={!total}
        aria-label={t["pdf.reader.pageInput"]}
        title={shortcutTitle(t["pdf.reader.pageInput"], "Enter / Esc")}
        style={{
          width: `calc(${Math.max(3, String(total).length)}ch + 12px)`,
          height: 28, padding: 0, fontSize: "inherit", fontWeight: 600, textAlign: "center",
        }}
        onFocus={(event) => {
          cancel.current = false;
          event.currentTarget.select();
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || (event.key !== "Escape" && event.key !== "Enter")) return;
          event.preventDefault();
          event.stopPropagation();
          cancel.current = event.key === "Escape";
          event.currentTarget.blur();
        }}
        onBlur={() => {
          if (!cancel.current && draft && Number.isFinite(Number(draft))) jump(Number(draft));
          setDraft(null);
        }}
      />
      <span className="text-muted" aria-hidden>/</span>
      <span className="text-tertiary">{total || "—"}</span>
    </div>
  );
}

export default function PdfReader({
  doc,
  active,
  focused,
  toolbarScope,
  splitOpen,
  onToggleSplit,
  toolbarTitle,
  onClose,
  onShowInFolder,
}: Props) {
  const { t } = useT();
  const { values } = useSettings();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const ratios = useRef(new Map<number, number>());
  const currentPageRef = useRef(1);
  const frameRef = useRef<number | null>(null);
  const restoredRef = useRef(false);
  const renderTiming = useRef<(() => void) | null>(null);
  const onPageRendered = useCallback(() => {
    renderTiming.current?.();
    renderTiming.current = null;
  }, []);

  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [outline, setOutline] = useState<PdfOutlineEntry[]>([]);
  const [numPages, setNumPages] = useState(0);
  const [baseWidth, setBaseWidth] = useState(0);
  const [containerWidth, setContainerWidth] = useState(0);
  const [zoom, setZoom] = useState(() => {
    const saved = getReaderState(doc.id);
    return saved ? saved.zoom : clampZoom(values.pdf_default_zoom / 100);
  });
  const [spread, setSpread] = useState(() => getReaderState(doc.id)?.spread ?? false);
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(true);
  const reveal = useCallback(() => setOpening(false), []);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<"pdf.reader.errorDesc" | "pdf.reader.password"
    | "pdf.reader.invalid" | "pdf.reader.missing" | null>(null);

  useEffect(() => {
    let cancelled = false;
    let stamp:string|undefined;
    let lease: ReturnType<typeof acquirePdf> | undefined;
    const finish = startLoad("pdf.open");
    renderTiming.current = startLoad("pdf.firstRender");
    const saved = getReaderState(doc.id);
    restoredRef.current = false;
    ratios.current.clear();
    const startPage = saved?.page ?? 1;
    setPdf(null);
    setOutline([]);
    setNumPages(0);
    setBaseWidth(0);
    currentPageRef.current = startPage;
    setCurrentPage(startPage);
    setZoom(saved ? saved.zoom : clampZoom(values.pdf_default_zoom / 100));
    setSpread(saved?.spread ?? false);
    setError(null);
    setLoading(true);
    setOpening(true);

    void (async () => {
      try {
        stamp=await window.desktop.catalogPdfRead(doc.path,doc.modifiedAt);
        if(cancelled)return;
        lease = acquirePdf(doc);
        const proxy = await lease.promise;
        if (cancelled) return;
        const firstPage = await proxy.getPage(1);
        const viewport = firstPage.getViewport({ scale: 1 });
        if (cancelled) return;
        ratios.current.set(1, viewport.height / viewport.width);
        setBaseWidth(viewport.width);
        setNumPages(proxy.numPages);
        setPdf(proxy);
        void window.desktop.catalogFeedback(doc.path,stamp,null).catch(()=>{});
        finish();
        void window.desktop.setPdfPageCount(doc.id, proxy.numPages,stamp).catch(()=>{});
        // Bookmarks resolve lazily in the background — a missing outline must
        // never delay the first page
        void loadPdfOutline(proxy)
          .then((items) => { if (!cancelled) setOutline(items); })
          .catch(() => { /* ignore broken bookmarks */ });
      } catch (reason) {
        if (cancelled) return;
        lease?.release(true);
        const failure = reason as { name?: string; status?: number; missing?: boolean } | null;
        if(stamp && (failure?.name==="InvalidPDFException" || failure?.name==="PasswordException"))
          void window.desktop.catalogFeedback(doc.path,stamp,failure.name==="PasswordException"?"unsupported":"invalid").catch(()=>{});
        if (failure?.name === "PasswordException") setError("pdf.reader.password");
        else if (failure?.name === "InvalidPDFException") setError("pdf.reader.invalid");
        else if (failure?.missing || failure?.status === 404) setError("pdf.reader.missing");
        else setError("pdf.reader.errorDesc");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      lease?.release();
    };
  }, [doc.id, doc.path, doc.modifiedAt, doc.fileSize, attempt]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setContainerWidth(el.clientWidth));
    observer.observe(el);
    setContainerWidth(el.clientWidth);
    return () => observer.disconnect();
  }, [pdf]);

  const inset = containerWidth < 560 ? 12 : 28;
  const availableWidth = Math.max(160, containerWidth - inset * 2);
  const spreadGap = containerWidth < 760 ? 8 : 16;
  const perPageWidth = spread
    ? Math.max(120, Math.floor((availableWidth - spreadGap) / 2))
    : availableWidth;
  const scale = baseWidth > 0 ? (perPageWidth / baseWidth) * zoom : 1;
  const pageWidth = baseWidth > 0 ? Math.round(baseWidth * scale) : 0;
  const rowCount = spread ? Math.ceil(numPages / 2) : numPages;

  const columns = spread ? 2 : 1;
  const rowWidth = pageWidth * columns + (spread ? spreadGap : 0);
  const ratioFor = useCallback((page: number) => (
    ratios.current.get(page) ?? ratios.current.get(1) ?? 1.414
  ), []);
  const rememberRatio = useCallback((page: number, ratio: number) => {
    ratios.current.set(page, ratio);
  }, []);
  const virtual = useVirtualizer({
    count: pdf && containerWidth > 0 ? rowCount : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: index => {
      const first = index * columns + 1;
      const second = spread && first < numPages ? ratioFor(first + 1) : 0;
      return Math.max(ratioFor(first), second) * pageWidth;
    },
    overscan: 2,
    gap: ROW_GAP,
    paddingStart: 28,
    paddingEnd: 28,
    scrollPaddingStart: 24,
  });

  const jumpToPage = useCallback((page: number) => {
    const target = Math.min(numPages || 1, Math.max(1, page));
    const row = Math.floor((target - 1) / columns);
    const height = scrollRef.current?.clientHeight ?? 0;
    const first = row * columns + 1;
    const ratio = spread && first < numPages ? Math.max(ratioFor(first), ratioFor(first + 1)) : ratioFor(first);
    const short = pageWidth * ratio < height - 48;
    virtual.scrollToIndex(row, { align: short ? "center" : "start" });
    currentPageRef.current = target;
    setCurrentPage(target);
  }, [numPages, columns, pageWidth, virtual, ratioFor]);

  const outlinePageById = useMemo(() => {
    const pages = new Map<string, number>();
    for (const item of outline) if (item.page != null) pages.set(item.id, item.page);
    return pages;
  }, [outline]);

  // The outline has no scroll spy of its own: the section in effect is the last
  // bookmark that starts at or before the page dominating the viewport
  const activeOutlineId = useMemo(() => {
    const current = currentPage || 1;
    let active: string | null = null;
    for (const item of outline) {
      if (item.page != null && item.page <= current) active = item.id;
    }
    return active;
  }, [outline, currentPage]);

  const jumpToOutline = useCallback((id: string) => {
    const page = outlinePageById.get(id);
    if (page != null) jumpToPage(page);
  }, [jumpToPage, outlinePageById]);

  const handleScroll = useCallback(() => {
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      const container = scrollRef.current;
      if (!container) return;
      // Binary search in the row measurements, including during a scrollbar
      // jump where the new row may not have a mounted element yet.
      const center = container.scrollTop + container.clientHeight / 2;
      const row = virtual.getVirtualItemForOffset(center + ROW_GAP / 2);
      if (!row) return;
      const first = row.index * columns + 1;
      const atTop = container.scrollTop <= 1;
      const atEnd = container.scrollTop + container.clientHeight >= container.scrollHeight - 1;
      const best = atTop ? 1 : atEnd ? (rowCount - 1) * columns + 1 : first;
      if (best !== currentPageRef.current) {
        currentPageRef.current = best;
        setCurrentPage(best);
      }
    });
  }, [virtual, columns, rowCount]);

  useEffect(() => {
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, [handleScroll]);

  // The page ratios survive a resize, pixel measurements do not.
  const measured = containerWidth > 0;
  useLayoutEffect(() => {
    if (!pdf || !measured) return;
    virtual.measure();
    if (restoredRef.current || currentPageRef.current > 1) jumpToPage(currentPageRef.current);
    restoredRef.current = true;
  }, [pdf, measured, pageWidth, spread, jumpToPage, virtual]);

  useEffect(() => {
    if (!numPages || !active) return;
    return () => {
      saveReaderState(doc.id, { page: currentPageRef.current, pages: numPages, zoom, spread });
    };
  }, [doc.id, numPages, zoom, spread, active]);

  useEffect(() => {
    if (!active || !focused) return;
    const handler = (e: KeyboardEvent) => {
      // A dialog owns the keyboard while it is open (its own Esc handling
      // runs on document, so ours must not also leave the reader).
      if (e.defaultPrevented || document.querySelector('[aria-modal="true"], [data-menu-root]')) return;
      const target = e.target as HTMLElement | null;
      const typing = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (typing) return;
      const step = spread ? 2 : 1;
      if (e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        jumpToPage(currentPageRef.current + step);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        jumpToPage(currentPageRef.current - step);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [active, focused, jumpToPage, onClose, spread]);

  const toolbar = useMemo<ToolbarContribution>(() => ({
    title: toolbarTitle,
    trailing: (
      <>
        <Button
          variant="ghost"
          size="icon-sm"
          active={spread}
          aria-pressed={spread}
          onClick={() => setSpread((value) => !value)}
          title={spread ? t["pdf.reader.single"] : t["pdf.reader.spread"]}
        >
          <Columns2 size={16} />
        </Button>
        <ToolbarGroup>
          <Button
            variant="ghost" size="icon-sm"
            disabled={!numPages || currentPage <= (spread ? 2 : 1)}
            title={shortcutTitle(t["pdf.reader.previous"], "← / PageUp")}
            aria-label={t["pdf.reader.previous"]}
            onClick={() => jumpToPage(currentPageRef.current - (spread ? 2 : 1))}
          >
            <ChevronLeft size={16} />
          </Button>
          <PagePosition key={doc.id} page={currentPage} total={numPages} jump={jumpToPage} />
          <Button
            variant="ghost" size="icon-sm"
            disabled={!numPages || (spread ? Math.ceil(currentPage / 2) : currentPage) >= rowCount}
            title={shortcutTitle(t["pdf.reader.next"], "→ / PageDown")}
            aria-label={t["pdf.reader.next"]}
            onClick={() => jumpToPage(currentPageRef.current + (spread ? 2 : 1))}
          >
            <ChevronRight size={16} />
          </Button>
        </ToolbarGroup>
      </>
    ),
    controls: (
      <ToolbarGroup>
        <Button
          variant="ghost" size="icon-sm"
          disabled={zoom <= MIN_ZOOM}
          title={t["imageViewer.zoomOut"]} aria-label={t["imageViewer.zoomOut"]}
          onClick={() => setZoom(clampZoom(zoom - ZOOM_STEP_PERCENT / 100))}
        >
          <ZoomOut size={16} />
        </Button>
        <Slider
          className="w-48"
          ariaLabel={t["pdf.reader.zoom"]}
          min={MIN_ZOOM * 100}
          max={MAX_ZOOM * 100}
          step={ZOOM_STEP_PERCENT}
          value={Math.round(zoom * 100)}
          onChange={(value) => setZoom(value / 100)}
          format={(value) => `${value}%`}
        />
        <Button
          variant="ghost" size="icon-sm"
          disabled={zoom >= MAX_ZOOM}
          title={t["imageViewer.zoomIn"]} aria-label={t["imageViewer.zoomIn"]}
          onClick={() => setZoom(clampZoom(zoom + ZOOM_STEP_PERCENT / 100))}
        >
          <ZoomIn size={16} />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={() => setZoom(1)} title={t["pdf.reader.fitWidth"]} aria-label={t["pdf.reader.fitWidth"]}>
          <Maximize2 size={16} />
        </Button>
      </ToolbarGroup>
    ),
    actions: (
      <ToolbarGroup>
        <ToolbarFileActions location={{ kind: "pdf", root: doc.repoPath, path: doc.path }} />
        <ToolbarSplitButton active={splitOpen} onClick={onToggleSplit} />
        <Button variant="ghost" size="icon-sm" onClick={onClose} title={shortcutTitle(t["editor.closeTab"], "Esc")} aria-label={t["editor.closeTab"]}>
          <X size={16} />
        </Button>
      </ToolbarGroup>
    ),
  }), [
    doc.repoPath, doc.path, doc.id, doc.title, doc.relPath, jumpToPage, rowCount, numPages, toolbarTitle, onClose,
    onToggleSplit, currentPage, splitOpen, spread, t, zoom,
  ]);

  useToolbarContribution(toolbarScope, toolbar);

  return (
    <div className={`${desk.materials} ${styles.reader} relative isolate flex h-full flex-col bg-base`}>
      {!loading && !error && (
        <OutlineCard
          items={outline}
          onJump={jumpToOutline}
          activeId={activeOutlineId}
          storageKey="ui_pdf_outline_collapsed"
          pdfGutter={Math.max(inset, (containerWidth - rowWidth) / 2)}
        />
      )}
      {/* Keep measuring the virtual scroller under the loader. Only the
          requested page (including a restored page), not overscan, reveals it. */}
      {(loading || (opening && !error && numPages > 0)) && <PendingContent />}
      {loading ? null : error ? (
        <EmptyState
          size="module"
          fill
          icon={<DataIssueIndicator size={28} reason={error === "pdf.reader.missing" ? "missing"
            : error === "pdf.reader.invalid" ? "invalid" : error === "pdf.reader.password" ? "locked" : "unreadable"} />}
          description={t[error]}
          actions={<>
            <Button variant="primary" size="sm" onClick={() => setAttempt(value => value + 1)}>
              {t["maintenance.recheck"]}
            </Button>
            <Button variant="soft" size="sm" onClick={onShowInFolder}>
              <FolderOpen size={14} />
              {t["pdf.showInFolder"]}
            </Button>
          </>}
        />
      ) : (
        <div ref={scrollRef} onScroll={handleScroll} className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable]">
          <div
            className="relative min-w-full"
            style={{
              width: rowWidth + 2 * inset,
              height: virtual.getTotalSize(),
              overflowAnchor: "none",
            }}
          >
            {pdf && virtual.getVirtualItems().map(row => {
              const start = row.index * columns + 1;
              const pages = spread && start < numPages ? [start, start + 1] : [start];
              return (
                <div
                  key={row.key}
                  data-index={row.index}
                  ref={virtual.measureElement}
                  className="absolute inset-x-0 top-0 flex items-start justify-center"
                  style={{ transform: `translateY(${row.start}px)`, gap: spreadGap }}
                >
                  {pages.map(pageNumber => (
                    <PdfPage
                      key={pageNumber}
                      pdf={pdf}
                      pageNumber={pageNumber}
                      width={pageWidth}
                      active={active}
                      initialRatio={ratioFor(pageNumber)}
                      rememberRatio={rememberRatio}
                      onRendered={onPageRendered}
                      onReady={opening && pageNumber === Math.min(numPages, Math.max(1, currentPage)) ? reveal : undefined}
                    />
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
