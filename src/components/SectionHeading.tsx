import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { DISPLAY_TITLE_FONT_FAMILY } from "../lib/displayTitle";
import Button from "./Button";
import { ChapterMark } from "./DiamondRule";
import SectionAddButton, { type SectionAddAction } from "./SectionAddButton";

/** Shared metrics for headings that live in the page flow (PDF, whiteboard, gallery). */
export const SECTION_HEADING_HEIGHT = 44;
export const SECTION_HEADING_SPACE = 12;

/** A heading in the page flow. Matches the SectionCard header baseline. */
export default function SectionHeading({
  title, count, tooltip, collapsible, children, add,
}: {
  title: ReactNode;
  count?: ReactNode;
  /** Hover label when the title is not a plain string. */
  tooltip?: string;
  collapsible?: { collapsed: boolean; label: string; onToggle: () => void };
  add?: SectionAddAction;
  children?: ReactNode;
}) {
  return (
    <header className="mb-3 flex h-11 min-w-0 items-center gap-2">
      {collapsible && (
        <Button variant="ghost" size="icon-xs" title={collapsible.label} aria-label={collapsible.label}
          aria-expanded={!collapsible.collapsed}
          onClick={event => { event.stopPropagation(); collapsible.onToggle(); }}>
          <ChevronRight size={14} className={`transition-transform ${collapsible.collapsed ? "" : "rotate-90"}`} />
        </Button>
      )}
      <span className="flex shrink-0 pl-0.5"><ChapterMark /></span>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <h2
          data-tooltip={tooltip ?? (typeof title === "string" ? title : undefined)}
          className="min-w-0 truncate text-section font-semibold tracking-[0.04em] text-primary"
          style={{ fontFamily: DISPLAY_TITLE_FONT_FAMILY }}
        >
          {title}
        </h2>
        {count != null && <span className="shrink-0 text-caption tabular-nums text-tertiary">{count}</span>}
        {children && <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1">{children}</div>}
      </div>
      {add && <SectionAddButton {...add} />}
    </header>
  );
}
