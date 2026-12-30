import { memo, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ChevronLeft, ListTree } from "lucide-react";
import { useT } from "../../i18n";
import { useSettings } from "../../lib/settings";
import Button from "../Button";
import DiamondRule from "../DiamondRule";

export interface OutlineItem {
  id: string;
  level: number;
  text: string;
}

const COLLAPSED_KEY = "ui_outline_collapsed";

// Measure against the text as before. Inside that space the note outline
// can give up a little width to keep clear of the paper edge.
const CARD_WIDTH = 208; // w-52
const CARD_INSET = 12; // left-3
const MIN_GAP = 10;
const HYSTERESIS = 24; // px of slack so a slow resize doesn't flicker

const CONTENT_SELECTOR = ".markdown-preview, .cm-content";

// The location tick stays in the same column at every heading depth.
function outlineItemClass(level: number, active: boolean): string {
  const base = "block w-full text-left pr-1.5 rounded-chip truncate transition-colors focus-visible:outline-accent focus-visible:-outline-offset-2";
  const typography = level === 1 ? "mt-1.5 first:mt-0 py-[5px] text-control font-semibold"
    : level === 2 ? "py-1 text-caption font-medium" : "py-[3px] text-caption";
  const color = active ? "active-bar text-[var(--accent-text)]"
    : level === 1 ? "text-primary hover:text-[var(--accent-text)]"
    : level === 2 ? "text-secondary hover:text-primary" : "text-tertiary hover:text-primary";
  return `${base} ${typography} ${color}`;
}

// Notes float directly in the margin. PDFs can be panned underneath the
// outline, so keep an independent surface behind their headings.
function OutlineCard({
  items,
  onJump,
  activeId,
  scrollPosition,
  storageKey = COLLAPSED_KEY,
  pdfGutter,
}: {
  items: OutlineItem[];
  onJump: (id: string) => void;
  activeId?: string | null;
  /** Shared by the two outline mounts of a single note pane. */
  scrollPosition?: RefObject<number>;
  storageKey?: string;
  /** Space beside the whole spread, independent of virtual page mounts. */
  pdfGutter?: number;
}) {
  const { t } = useT();
  const { values } = useSettings();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(storageKey) === "1");
  // Measured: no room to float beside the text.
  const [narrow, setNarrow] = useState(false);
  const [pdfNarrowOverride, setPdfNarrowOverride] = useState(false);
  const pdf = pdfGutter !== undefined;
  const hasItems = items.length > 0;
  const toggleDisabled = narrow && !pdf;
  const isCollapsed = collapsed || (narrow && !pdfNarrowOverride);
  const floating = pdf && !isCollapsed;
  const rootRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const setCollapsedPersisted = (value: boolean) => {
    setCollapsed(value);
    localStorage.setItem(storageKey, value ? "1" : "0");
  };

  // The card is absolutely positioned, so its offsetParent is the full-width
  // pane that also centres the text column — exactly the box to measure.
  useLayoutEffect(() => {
    if (!hasItems) return;
    const needed = CARD_INSET + CARD_WIDTH + MIN_GAP;
    if (pdfGutter !== undefined) {
      setNarrow(prev => pdfGutter < needed + (prev ? HYSTERESIS : -HYSTERESIS));
      setPdfNarrowOverride(false);
      return;
    }
    const host = rootRef.current?.offsetParent as HTMLElement | null;
    if (!host) return;
    let lastMeasured = { host: -1, probe: -1, pad: -1 };
    const measure = () => {
      const probe = host.querySelector<HTMLElement>(CONTENT_SELECTOR);
      const hostWidth = host.clientWidth;
      const probeWidth = probe?.clientWidth ?? -1;
      // Only the column's left edge matters, so skip the rect reads while the
      // markdown keeps growing in height (every keystroke resizes the probe).
      const padding = probe ? parseFloat(getComputedStyle(probe).paddingLeft) || 0 : -1;
      if (lastMeasured.host === hostWidth && lastMeasured.probe === probeWidth && lastMeasured.pad === padding) return;
      lastMeasured = { host: hostWidth, probe: probeWidth, pad: padding };
      let gutter: number;
      if (probe) {
        // Distance from the pane's left edge to where the text actually
        // starts: the probe's own box plus its left padding (the editor's
        // .cm-content carries the inset, the preview's parent does).
        gutter = probe.getBoundingClientRect().left - host.getBoundingClientRect().left + padding;
      } else {
        // Content not mounted yet (CodeMirror builds .cm-content after this
        // effect): fall back to the centred-column arithmetic.
        const textWidth = Math.min(values.content_width, hostWidth);
        gutter = (hostWidth - textWidth) / 2 + Math.min(40, Math.max(24, hostWidth * 0.06));
      }
      // Wait for extra room before reopening during a resize.
      setNarrow(prev => gutter < needed + (prev ? HYSTERESIS : 0));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    const probe = host.querySelector<HTMLElement>(CONTENT_SELECTOR);
    if (probe) observer.observe(probe);
    let mountObserver: MutationObserver | undefined;
    if (!probe) {
      mountObserver = new MutationObserver(() => {
        const mounted = host.querySelector<HTMLElement>(CONTENT_SELECTOR);
        if (!mounted) return;
        observer.observe(mounted);
        measure();
        mountObserver?.disconnect();
      });
      mountObserver.observe(host, { childList: true, subtree: true });
    }
    return () => {
      observer.disconnect();
      mountObserver?.disconnect();
    };
  }, [hasItems, pdfGutter, values.content_width]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || !scrollPosition) return;
    list.scrollTop = scrollPosition.current;
  }, [scrollPosition, isCollapsed, hasItems]);

  // Keep the active entry visible inside the outline's own scroll box. Only
  // nudges when it leaves the viewport, so scrolling the note doesn't fight
  // with the user reading the outline. Layout effect so a mode switch (which
  // remounts this card) positions the list before the first paint.
  useLayoutEffect(() => {
    if (!activeId || isCollapsed) return;
    const list = listRef.current;
    if (!list) return;
    const el = list.querySelector<HTMLElement>('[aria-current="location"]');
    if (!el) return;
    const listRect = list.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    if (elRect.top < listRect.top) list.scrollTop -= listRect.top - elRect.top;
    else if (elRect.bottom > listRect.bottom) list.scrollTop += elRect.bottom - listRect.bottom;
  }, [activeId, isCollapsed, hasItems]);

  if (!hasItems) return null;

  const toggleLabel = toggleDisabled ? t["editor.outlineUnavailable"] : t[isCollapsed ? "editor.outline" : "editor.foldCard"];

  return (
    <nav
      ref={rootRef}
      aria-label={t["editor.outline"]}
      data-glass-surface={floating ? "" : undefined}
      style={pdf || isCollapsed ? undefined : { maxWidth: `calc((100% - var(--content-width)) / 2 - ${2 * CARD_INSET}px - var(--note-binding, 0px))` }}
      className={`absolute left-3 top-3 z-20 flex max-h-[calc(100%-2.25rem)] w-52 max-w-[calc(100%-1.5rem)] flex-col ${
        floating ? "rounded-control border border-line bg-surface p-2 shadow-popover" : "pointer-events-none"
      }`}
    >
      <div className="flex shrink-0 items-center gap-2">
        <span className={`pointer-events-auto inline-flex${toggleDisabled ? " cursor-not-allowed" : ""}`} data-tooltip={toggleDisabled ? toggleLabel : undefined}>
          <Button
            variant={pdf && isCollapsed ? "soft" : "ghost"} size="icon-xs" disabled={toggleDisabled}
            title={toggleLabel} aria-label={toggleLabel} aria-expanded={!isCollapsed}
            className={toggleDisabled ? "pointer-events-none" : undefined}
            onClick={() => {
              setCollapsedPersisted(!isCollapsed);
              if (pdf && narrow) setPdfNarrowOverride(isCollapsed);
            }}
          >
            {isCollapsed ? <ListTree size={13} /> : <ChevronLeft size={13} />}
          </Button>
        </span>
        {!isCollapsed && <>
          <span className="truncate text-control font-semibold text-secondary">{t["editor.outline"]}</span>
          <DiamondRule mirror />
          <span className="pr-1 text-caption tabular-nums text-muted">{items.length}</span>
        </>}
      </div>
      {!isCollapsed && <div
        ref={listRef}
        onScroll={scrollPosition ? event => { scrollPosition.current = event.currentTarget.scrollTop; } : undefined}
        className={`pointer-events-auto mt-2 min-h-0 overflow-y-auto p-1${pdf ? " motion-fade" : ""}`}
      >
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <button
              key={item.id}
              onClick={() => onJump(item.id)}
              data-tooltip={item.text}
              aria-current={active ? "location" : undefined}
              className={outlineItemClass(item.level, active)}
              style={{ paddingLeft: 10 + Math.min(item.level - 1, 3) * 10 }}
            >
              {item.text}
            </button>
          );
        })}
      </div>}
    </nav>
  );
}

// A virtualized reader can update on every scroll frame between headings.
export default memo(OutlineCard);
