import type { ReactNode } from "react";
import Button from "../Button";

interface Action {
  label: string;
  onClick: () => void;
  icon?: ReactNode;
}

interface Props {
  icon: ReactNode;
  eyebrow?: string;
  title: string;
  primary?: Action;
  /** Fill the scroll viewport and center vertically (full-page empty states). */
  center?: boolean;
}

/**
 * Shared first-run state for every growth view: a glyph, an optional eyebrow,
 * the view title and exactly one obvious next action.
 */
export default function GrowthEmptyGuide({
  icon,
  eyebrow,
  title,
  primary,
  center = false,
}: Props) {
  return (
    <div
      className={`flex w-full flex-col items-center px-6 py-6 text-center anim-fade-in ${
        center ? "min-h-full justify-center" : ""
      }`}
    >
      <div className="flex w-full max-w-[420px] flex-col items-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent-muted)] text-[var(--accent-text)] ring-1 ring-inset ring-[var(--accent-border)]">
          {icon}
        </span>
        {eyebrow && (
          <p className="mt-6 text-caption font-medium uppercase tracking-[0.12em] text-tertiary">
            {eyebrow}
          </p>
        )}
        <h2 className="mt-3 text-xl font-semibold text-primary">{title}</h2>

        {primary && (
          <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
            <Button variant="primary" size="sm" onClick={primary.onClick}>
              {primary.icon}
              {primary.label}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
