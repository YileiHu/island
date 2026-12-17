import type { ReactNode } from "react";
import { DISPLAY_TITLE_FONT_FAMILY } from "../../lib/displayTitle";
import { ChapterMark } from "../DiamondRule";
import SectionAddButton, { type SectionAddAction } from "../SectionAddButton";

/** A heading in the page flow. The surrounding section owns its layout and scroll area. */
export default function GrowthSectionHeading({
  title, count, children, add,
}: {
  title: string;
  count?: ReactNode;
  add?: SectionAddAction;
  children?: ReactNode;
}) {
  return (
    <header className="mb-3 flex min-w-0 items-start gap-2">
      <span className="mt-2 flex shrink-0 pl-0.5"><ChapterMark /></span>
      <div className="flex min-h-6 min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1">
        <h2
          className="min-w-0 break-words text-section font-semibold text-primary"
          style={{ fontFamily: DISPLAY_TITLE_FONT_FAMILY }}
        >
          {title}
        </h2>
        {count != null && <span className="text-caption tabular-nums text-tertiary">{count}</span>}
        {children && <div className="ml-auto flex min-w-0 items-center gap-1 self-center">{children}</div>}
      </div>
      {add && <SectionAddButton {...add} />}
    </header>
  );
}
