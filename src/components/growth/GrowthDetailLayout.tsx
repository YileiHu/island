import type { ReactNode } from "react";
import { useElementSize } from "../useElementSize";
import GrowthDisplayTitle from "./GrowthDisplayTitle";

/** The page owns scrolling. Both columns grow with their contents. */
export default function GrowthDetailLayout({ heading, children, aside }: {
  heading: ReactNode;
  children: ReactNode;
  aside: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-7">
      {heading}
      <GrowthColumns aside={aside}>{children}</GrowthColumns>
    </div>
  );
}

export function GrowthColumns({ children, aside, season = false }: {
  children: ReactNode;
  aside: ReactNode;
  season?: boolean;
}) {
  const [ref, { width }] = useElementSize<HTMLDivElement>();
  return (
    <div ref={ref} className="min-w-0">
      <div className={aside && width >= 840
        ? season
          ? "grid grid-cols-[minmax(0,1fr)_clamp(320px,38%,540px)] items-start gap-8"
          : "grid grid-cols-[minmax(0,1fr)_clamp(300px,32%,400px)] items-start gap-8"
        : "space-y-6"}>
        <div className={season ? "min-w-0 space-y-8" : "min-w-0 space-y-6"}>{children}</div>
        {aside && <aside className="min-w-0 space-y-5">{aside}</aside>}
      </div>
    </div>
  );
}

export function GrowthTimelineNode({ index, count, children }: {
  index: number; count: number; children: ReactNode;
}) {
  return (
    <div className="relative pb-2 pl-3">
      {index > 0 && <span aria-hidden className="absolute left-0 top-0 h-4 w-px bg-strong/70" />}
      {index < count - 1 && <span aria-hidden className="absolute bottom-0 left-0 top-4 w-px bg-strong/70" />}
      <span aria-hidden className="absolute -left-[3px] top-[13px] size-[7px] rounded-full bg-[var(--accent)]" />
      {children}
    </div>
  );
}

export function GrowthDetailHeading({ title, intro, children }: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <header className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <GrowthDisplayTitle as="h2" tier="l" glowColor="var(--accent-muted)" className="min-w-0 break-words text-primary">
          {title}
        </GrowthDisplayTitle>
        {children}
      </div>
      {intro.trim() && (
        <p className="max-w-[800px] whitespace-pre-wrap break-words text-body leading-relaxed text-secondary">
          {intro}
        </p>
      )}
    </header>
  );
}
