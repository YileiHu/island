import type { ComponentProps, ReactNode } from "react";

/** A heading in the page flow. The surrounding section owns its layout and scroll area. */
export default function GrowthSectionHeading({
  title, count, children,
}: {
  title: string;
  count?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mb-3 flex min-h-6 shrink-0 flex-wrap items-baseline gap-x-2 gap-y-1">
      <h2 className="min-w-0 break-words text-section font-semibold text-primary">{title}</h2>
      {count != null && <span className="text-caption tabular-nums text-tertiary">{count}</span>}
      {children && <div className="ml-auto flex min-w-0 items-center gap-1 self-center">{children}</div>}
    </header>
  );
}

export function ChapterMark() {
  return <span aria-hidden className="inline-block size-1.5 shrink-0 rotate-45 bg-[var(--accent-text)] opacity-70" />;
}

export function ChronicleHeading(props: ComponentProps<typeof GrowthSectionHeading>) {
  return (
    <div className="flex min-w-0 items-start gap-2.5 [&_h2]:[font-family:var(--font-display)]">
      <span className="mt-2 flex"><ChapterMark /></span>
      <div className="min-w-0 flex-1">
        <GrowthSectionHeading {...props} />
      </div>
    </div>
  );
}
