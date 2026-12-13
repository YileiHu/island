import { useCallback, useEffect, useMemo, useRef, useState, useLayoutEffect } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Columns3,
  FolderOpen,
  Maximize2,
  TriangleAlert,
  X,
} from "lucide-react";
import { useT } from "../../i18n";
import { shortcutTitle } from "../../lib/useShortcuts";
import { useSettings } from "../../lib/settings";
import { useToolbarContribution, type ToolbarContribution } from "../toolbar/ToolbarProvider";
import Button from "../Button";
import NumericInput from "../NumericInput";
import { Slider } from "../Slider";
import { getReaderState, saveReaderState } from "../../lib/pdfReaderState";
import EmptyState from "../EmptyState";
import Spinner from "../Spinner";
import OutlineCard from "../editor/OutlineCard";
import { loadPdf } from "./pdfjs";
import PdfPage from "./PdfPage";
import { loadPdfOutline, type PdfOutlineEntry } from "./pdfOutline";
import { pdfDocumentUrl, type PdfDocument } from "./types";

interface Props {
  doc: PdfDocument;
  active: boolean;
  focused: boolean;
  toolbarScope: string;
  splitOpen: boolean;
  onToggleSplit: () => void;
  onBackToLibrary: () => void;
  onClose: () => void;
  onShowInFolder: () => void;
}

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
    <div className="flex items-baseline gap-1.5 text-control tabular-nums">
      <NumericInput
        value={draft ?? String(page)}
        onChange={setDraft}
        disabled={!total}
        aria-label={t["pdf.reader.pageInput"]}
        title={shortcutTitle(t["pdf.reader.pageInput"], "Enter / Esc")}
        className="border-b border-transparent hover:border-strong focus-within:!border-accent"
        style={{
          width: `${Math.max(3, String(total).length) + 0.5}ch`,
          height: 24, padding: 0, border: 0, borderRadius: 0, background: "transparent",
          boxShadow: "none", fontSize: "inherit", fontWeight: 600, textAlign: "center",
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
  onBackToLibrary,
  onClose,
  onShowInFolder,
}: Props) {
  const { t } = useT();
  const { values } = useSettings();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pageEls = useRef(new Map<number, HTMLDivElement>());
  const currentPageRef = useRef(1);
  const frameRef = useRef<number | null>(null);
  const restoredRef = useRef(false);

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
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let proxy: PDFDocumentProxy | null = null;
    const saved = getReaderState(doc.id);
    restoredRef.current = false;
    const startPage = saved?.page ?? 1;
    setPdf(null);
    setOutline([]);
    setNumPages(0);
    setBaseWidth(0);
    currentPageRef.current = startPage;
    setCurrentPage(startPage);
    setZoom(saved ? saved.zoom : clampZoom(values.pdf_default_zoom / 100));
    setSpread(saved?.spread ?? false);
    setError("");
    setLoading(true);

    void (async () => {
      try {
        proxy = await loadPdf(pdfDocumentUrl(doc.id));
        if (cancelled) {
          void proxy.loadingTask.destroy().catch(() => { /* ignore */ });
          return;
        }
        const firstPage = await proxy.getPage(1);
        const viewport = firstPage.getViewport({ scale: 1 });
        if (cancelled) return;
        setBaseWidth(viewport.width);
        setNumPages(proxy.numPages);
        setPdf(proxy);
        void window.desktop.setPdfPageCount(doc.id, proxy.numPages);
        // Bookmarks resolve lazily in the background — a missing outline must
        // never delay the first page
        void loadPdfOutline(proxy)
          .then((items) => { if (!cancelled) setOutline(items); })
          .catch(() => { /* ignore broken bookmarks */ });
      } catch {
        if (!cancelled) setError(t["pdf.reader.errorDesc"]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      if (proxy) void proxy.loadingTask.destroy().catch(() => { /* ignore */ });
    };
    // t is intentionally read once per document open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setContainerWidth(el.clientWidth));
    observer.observe(el);
    setContainerWidth(el.clientWidth);
    return () => observer.disconnect();
  }, [pdf]);

  const registerPage = useCallback((pageNumber: number, el: HTMLDivElement | null) => {
    if (el) pageEls.current.set(pageNumber, el);
    else pageEls.current.delete(pageNumber);
  }, []);

  const jumpToPage = useCallback((page: number) => {
    const target = Math.min(numPages || 1, Math.max(1, page));
    const el = pageEls.current.get(target);
    if (el) el.scrollIntoView({ block: "start" });
    currentPageRef.current = target;
    setCurrentPage(target);
  }, [numPages]);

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
      const rect = container.getBoundingClientRect();
      const centerY = rect.top + rect.height / 2;
      let best = currentPageRef.current;
      let bestDistance = Infinity;
      pageEls.current.forEach((el, pageNumber) => {
        const pageRect = el.getBoundingClientRect();
        const distance = Math.abs(pageRect.top + pageRect.height / 2 - centerY);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = pageNumber;
        }
      });
      if (spread) best -= (best - 1) % 2;
      if (best !== currentPageRef.current) {
        currentPageRef.current = best;
        setCurrentPage(best);
      }
    });
  }, [spread]);

  useEffect(() => {
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, []);

  // Re-anchor after page refs are attached and the new row layout is known.
  const measured = containerWidth > 0;
  useLayoutEffect(() => {
    if (!pdf || !measured) return;
    if (restoredRef.current || currentPageRef.current > 1) jumpToPage(currentPageRef.current);
    restoredRef.current = true;
  }, [pdf, measured, zoom, spread, jumpToPage]);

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

  const inset = containerWidth < 560 ? 12 : 28;
  const availableWidth = Math.max(160, containerWidth - inset * 2);
  const spreadGap = containerWidth < 760 ? 8 : 16;
  const perPageWidth = spread
    ? Math.max(120, Math.floor((availableWidth - spreadGap) / 2))
    : availableWidth;
  const scale = baseWidth > 0 ? (perPageWidth / baseWidth) * zoom : 1;
  const pageWidth = baseWidth > 0 ? Math.round(baseWidth * scale) : 0;
  const rowCount = spread ? Math.ceil(numPages / 2) : numPages;

  const toolbar = useMemo<ToolbarContribution>(() => ({
    title: (
      <>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onBackToLibrary}
          title={t["workspace.backToLibrary"]}
        >
          <ArrowLeft size={16} />
        </Button>
        <h1 className="min-w-0 truncate" title={`${doc.title}\n${doc.relPath}`}>{doc.title}</h1>
      </>
    ),
    trailing: (
      <div className="flex items-center gap-1">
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
        <div className="mx-1 h-5 w-px shrink-0 bg-line/70" />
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
      </div>
    ),
    controls: (
      <>
        <Slider
          className="w-44"
          ariaLabel={t["pdf.reader.zoom"]}
          min={MIN_ZOOM * 100}
          max={MAX_ZOOM * 100}
          step={ZOOM_STEP_PERCENT}
          value={Math.round(zoom * 100)}
          onChange={(value) => setZoom(value / 100)}
          format={(value) => `${value}%`}
        />
        <Button variant="ghost" size="icon-sm" onClick={() => setZoom(1)} title={t["pdf.reader.fitWidth"]}>
          <Maximize2 size={16} />
        </Button>
      </>
    ),
    actions: (
      <>
        <Button
          variant="ghost"
          size="icon-sm"
          active={splitOpen}
          onClick={onToggleSplit}
          title={splitOpen ? t["workspace.closeSplit"] : t["workspace.openSplit"]}
        >
          <Columns3 size={16} />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={onShowInFolder} title={t["pdf.showInFolder"]}>
          <FolderOpen size={16} />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={onClose} title={shortcutTitle(t["editor.closeTab"], "Esc")} aria-label={t["editor.closeTab"]}>
          <X size={16} />
        </Button>
      </>
    ),
  }), [
    doc.id, doc.title, doc.relPath, jumpToPage, rowCount, numPages, onBackToLibrary, onClose, onShowInFolder,
    onToggleSplit, currentPage, splitOpen, spread, t, zoom,
  ]);

  useToolbarContribution(toolbarScope, toolbar);

  return (
    <div className="relative h-full flex flex-col">
      {!loading && !error && (
        <OutlineCard
          items={outline}
          onJump={jumpToOutline}
          activeId={activeOutlineId}
          storageKey="ui_pdf_outline_collapsed"
          pdf
        />
      )}
      {loading ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-muted">
          <Spinner size={22} />
          <span className="text-caption">{t["pdf.reader.loading"]}</span>
        </div>
      ) : error ? (
        <EmptyState
          size="module"
          fill
          icon={<TriangleAlert size={28} className="text-warning" />}
          description={error}
          actions={<>
            <Button variant="secondary" size="sm" onClick={onShowInFolder}>
              <FolderOpen size={14} />
              {t["pdf.showInFolder"]}
            </Button>
            <Button variant="ghost" size="sm" onClick={onBackToLibrary}>
              {t["workspace.backToLibrary"]}
            </Button>
          </>}
        />
      ) : (
        <div ref={scrollRef} onScroll={handleScroll} className="min-h-0 flex-1 overflow-auto bg-tint/[0.04] [scrollbar-gutter:stable]">
          <div className="flex min-w-full w-max flex-col items-center gap-6 py-7" style={{ paddingInline: inset }}>
            {pdf && pageWidth > 0 && Array.from({ length: rowCount }, (_, row) => {
              const start = spread ? row * 2 + 1 : row + 1;
              const pages = spread
                ? [start, start + 1].filter((pageNumber) => pageNumber <= numPages)
                : [start];
              return (
                <div key={start} className="flex items-start justify-center" style={{ gap: spreadGap }}>
                  {pages.map((pageNumber) => (
                    <div key={pageNumber} className="scroll-mt-4">
                      <PdfPage
                        pdf={pdf}
                        pageNumber={pageNumber}
                        width={pageWidth}
                        active={active}
                        registerRef={registerPage}
                      />
                    </div>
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
