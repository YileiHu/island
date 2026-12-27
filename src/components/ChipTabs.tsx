import { useLayoutEffect, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuItem } from "./DropdownMenu";
import { useT } from "../i18n";
import { useSlidingThumb } from "../lib/useSlidingThumb";

export interface ChipTab<T extends string | number> {
  key: T;
  label: string;
  /** Small value after the label, e.g. a weight percentage. */
  meta?: string;
  /** Leading colour dot; pass a resolved CSS colour. */
  dot?: string;
  /** Overrides the selected chip's fill and text colours. */
  tone?: { background: string; color: string };
  disabled?: boolean;
}

interface Props<T extends string | number> {
  items: readonly ChipTab<T>[];
  value: T | null;
  onChange: (key: T | null) => void;
  /** Adds a leading chip mapped to `null` (e.g. "all"). */
  allLabel?: string;
  /**
   * Measure how many chips the track holds, keep those and move the rest into
   * a "more" menu. The visible chips stretch, so the track is always full.
   */
  collapse?: boolean;
  /** Rendered after the track, pushed to the right (e.g. an edit button). */
  trailing?: ReactNode;
  className?: string;
  ariaLabel?: string;
}

const CHIP_BASE =
  "chip-tabs-option flex h-[27px] items-center justify-center gap-1.5 overflow-hidden whitespace-nowrap rounded-pill px-2.5 py-0 text-caption leading-none";

/**
 * A flat filter strip with a solid fill on the selected chip.
 *
 * Chips always fill the track. With `collapse` the strip measures how many fit
 * at their natural width (off-screen mirror) and puts the rest into a "more"
 * menu, so long lists neither scroll nor leave empty track; the active chip
 * keeps its label on the "more" chip while it is hidden in the menu.
 */
export default function ChipTabs<T extends string | number>({
  items,
  value,
  onChange,
  allLabel,
  collapse = false,
  trailing,
  className = "",
  ariaLabel,
}: Props<T>) {
  const { t } = useT();
  const moreLabel = t["common.more"];
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);

  const hasAll = allLabel !== undefined;
  const total = items.length + (hasAll ? 1 : 0);
  const collapsing = collapse && total > 1;

  const [fitCount, setFitCount] = useState(total);
  const { trackRef, thumbRef } = useSlidingThumb(value);
  const measureRef = useRef<HTMLDivElement>(null);
  const moreMeasureRef = useRef<HTMLButtonElement>(null);

  const visibleCount = collapsing ? Math.min(fitCount, total) : total;

  const hiddenStart = visibleCount - (hasAll ? 1 : 0);
  const itemIndex = items.findIndex((item) => item.key === value);
  const activeItem = items[itemIndex];
  const hiddenItems = collapsing ? items.slice(hiddenStart) : [];
  const menuHasDots = hiddenItems.some(item => item.dot);
  const activeInMenu = collapsing && itemIndex >= 0 && itemIndex >= hiddenStart;
  const measureSignature = JSON.stringify([
    allLabel,
    ...items.map(({ label, meta, dot }) => [label, meta, Boolean(dot)]),
  ]);

  // A menu that outlives a selection change would cover the new chip.
  useEffect(() => {
    setMoreOpen(false);
  }, [value]);

  // How many chips fit at their natural width? Measured off-screen so the count
  // is exact for the current font and labels, not a fixed guess.
  useLayoutEffect(() => {
    if (!collapsing) {
      setFitCount(total);
      return;
    }
    const scroller = trackRef.current;
    const measure = measureRef.current;
    if (!scroller || !measure) return;
    const compute = () => {
      const available = scroller.clientWidth;
      const nodes = Array.from(measure.children) as HTMLElement[];
      if (nodes.length === 0 || available <= 0) return;
      const widths = nodes.map((node) => node.offsetWidth);
      let count = 0;
      let used = 0;
      for (const width of widths) {
        if (used + width <= available) {
          used += width;
          count += 1;
        } else {
          break;
        }
      }
      if (count < widths.length) {
        const moreWidth = moreMeasureRef.current?.offsetWidth ?? 0;
        while (count > 1 && used + moreWidth > available) {
          count -= 1;
          used -= widths[count];
        }
        count = Math.max(1, count);
      } else {
        count = widths.length;
      }
      setFitCount((previous) => (previous === count ? previous : count));
    };
    compute();
    const observer = new ResizeObserver(compute);
    observer.observe(scroller);
    observer.observe(measure);
    return () => observer.disconnect();
  }, [collapsing, total, measureSignature, moreLabel, trackRef]);

  const chipClass = `${CHIP_BASE} min-w-0 flex-1 text-tertiary transition-colors duration-fast motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-40`;

  // Equal side tracks keep the label centered even when a count or dot
  // appears on only one side. The measuring mirror uses this same layout.
  const chipContent = (item: ChipTab<T>) => item.dot || item.meta ? (
    <span className="inline-grid min-w-0 max-w-full grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-x-1">
      {item.dot && (
        <span
          aria-hidden
          className="col-start-1 row-start-1 size-1.5 justify-self-end rounded-full"
          style={{ backgroundColor: item.dot }}
        />
      )}
      <span className="col-start-2 row-start-1 truncate">{item.label}</span>
      {item.meta && (
        <span className="col-start-3 row-start-1 justify-self-start tabular-nums opacity-70">{item.meta}</span>
      )}
    </span>
  ) : <span className="truncate">{item.label}</span>;

  const renderChip = (index: number) => {
    if (hasAll && index === 0) {
      return (
        <button
          key="__all__"
          type="button"
          role="tab"
          data-tooltip={allLabel}
          aria-selected={value === null}
          onClick={() => onChange(null)}
          className={chipClass}
        >
          <span className="truncate">{allLabel}</span>
        </button>
      );
    }
    const item = items[index - (hasAll ? 1 : 0)];
    if (!item) return null;
    const active = item.key === value;
    return (
      <button
        key={String(item.key)}
        type="button"
        role="tab"
        aria-selected={active}
        data-tooltip={item.label}
        disabled={item.disabled}
        onClick={() => onChange(active ? null : item.key)}
        className={chipClass}
        style={active && item.tone ? { color: item.tone.color } : undefined}
      >
        {chipContent(item)}
      </button>
    );
  };

  return (
    <div className={`flex min-w-0 items-center gap-2 ${className}`} role="presentation">
      <div className="relative min-w-0 flex-1 px-[3px] py-[2px]">
        <div ref={trackRef} data-sliding-thumb-track="" role="tablist" aria-label={ariaLabel} className="flex w-full overflow-clip">
          <span
            ref={thumbRef}
            data-sliding-thumb=""
            className="rounded-pill"
            style={activeItem?.tone ? { background: activeItem.tone.background, color: activeItem.tone.color } : undefined}
            aria-hidden
            hidden
          />
          {Array.from({ length: visibleCount }, (_, index) => renderChip(index))}

          {collapsing && visibleCount < total && (
            <button
              ref={moreRef}
              type="button"
              role="tab"
              aria-selected={activeInMenu}
              data-tooltip={activeInMenu ? activeItem.label : moreLabel}
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((open) => !open)}
              className={chipClass}
              style={activeInMenu && activeItem.tone ? { color: activeItem.tone.color } : undefined}
            >
              <span className="max-w-[10rem] truncate">
                {activeInMenu ? activeItem.label : moreLabel}
              </span>
              <ChevronDown size={12} className="flex-shrink-0 opacity-70" />
            </button>
          )}
        </div>
      </div>

      {/* Off-screen mirror used only for measuring natural chip widths. */}
      {collapsing && (
        <>
          <div
            ref={measureRef}
            aria-hidden
            className="pointer-events-none invisible fixed left-[-9999px] top-0 flex"
          >
            {hasAll && (
              <button type="button" tabIndex={-1} className={`${CHIP_BASE} flex-shrink-0`}>
                {allLabel}
              </button>
            )}
            {items.map((item) => (
              <button
                key={String(item.key)}
                type="button"
                tabIndex={-1}
                className={`${CHIP_BASE} flex-shrink-0`}
              >
                {chipContent(item)}
              </button>
            ))}
          </div>
          <button
            ref={moreMeasureRef}
            type="button"
            tabIndex={-1}
            aria-hidden
            className={`pointer-events-none invisible fixed left-[-9999px] top-0 flex-shrink-0 ${CHIP_BASE}`}
          >
            <span>{moreLabel}</span>
            <ChevronDown size={12} className="flex-shrink-0" />
          </button>
        </>
      )}

      {trailing && <div className="flex flex-shrink-0 items-center">{trailing}</div>}

      {collapsing && (
        <DropdownMenu open={moreOpen} onClose={() => setMoreOpen(false)} anchorRef={moreRef}>
          {hiddenItems.map((item) => (
            <DropdownMenuItem
              key={String(item.key)}
              icon={menuHasDots ? item.dot ? <span className="size-1.5 rounded-full" style={{ backgroundColor: item.dot }} /> : null : undefined}
              active={item.key === value}
              onClick={() => {
                onChange(item.key);
                setMoreOpen(false);
              }}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate">{item.label}</span>
                {item.meta && <span className="ml-1 text-caption text-faint">{item.meta}</span>}
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenu>
      )}
    </div>
  );
}
