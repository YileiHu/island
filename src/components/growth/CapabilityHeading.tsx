import type { ReactNode } from "react";
import DiamondRule from "../DiamondRule";
import DisplayTitle from "../DisplayTitle";
import LaurelBranch from "./LaurelBranch";

export function CapabilityLaurels({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-center justify-center gap-1 text-tertiary [&>svg]:h-8 [&>svg]:w-5 [&>svg]:shrink-0">
      <LaurelBranch />
      {children}
      <LaurelBranch mirror />
    </span>
  );
}

export default function CapabilityHeading({ title }: { title: string }) {
  return (
    <h2 className="mb-3 flex min-w-0 items-center gap-3 text-tertiary">
      <DiamondRule />
      <CapabilityLaurels>
        <DisplayTitle as="span" tier="s" glowColor="var(--accent-muted)" title={title} className="truncate text-primary">
          {title}
        </DisplayTitle>
      </CapabilityLaurels>
      <DiamondRule mirror />
    </h2>
  );
}

/** Mirrored branches frame the year. The rules collapse first in a split pane. */
function YearOrnament({ mirror = false }: { mirror?: boolean }) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none flex min-w-0 flex-1 items-center gap-2 text-[var(--accent-text)] ${mirror ? "-scale-x-100" : ""}`}
    >
      <DiamondRule />
      <LaurelBranch />
    </span>
  );
}

export function YearHero({ year }: { year: number }) {
  return (
    <header className="flex min-w-0 items-center justify-center gap-1 py-2">
      <YearOrnament />
      <DisplayTitle
        key={year}
        as="h2"
        tier="xl"
        glowColor="var(--accent-muted)"
        className="growth-rise text-primary"
      >
        {year}
      </DisplayTitle>
      <YearOrnament mirror />
    </header>
  );
}
