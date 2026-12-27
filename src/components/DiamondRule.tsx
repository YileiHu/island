/** A fading rule with a diamond at the end nearest the heading. */
export default function DiamondRule({ mirror = false, inheritColor = false }: {
  mirror?: boolean;
  /** Rank and grade ornaments belong to their enclosing palette. */
  inheritColor?: boolean;
}) {
  return (
    <span aria-hidden className={`flex min-w-0 flex-1 items-center ${inheritColor ? "" : "text-[var(--accent-2)]"} ${mirror ? "-scale-x-100" : ""}`}>
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-current opacity-30" />
      <span className="size-1.5 shrink-0 rotate-45 bg-current opacity-60" />
    </span>
  );
}

/** Accent diamond bullet for display headings. */
export function ChapterMark() {
  return <span aria-hidden className="inline-block size-1.5 shrink-0 rotate-45 bg-[var(--accent-2)]" />;
}
