export const SELECTED_COVER_CLASSES = "bg-[var(--accent-muted)] ring-2 ring-accent";
/** Hover highlight for a drop target that fills a block (group section, card). */
export const DROP_TARGET_CLASSES = SELECTED_COVER_CLASSES;
/** Same highlight for a drop target inside an inset row (sidebar collection). */
export const DROP_TARGET_INSET_CLASSES = "bg-[var(--accent-muted)] ring-2 ring-inset ring-accent";
/** Shared keyboard focus ring for openable cards. */
export const CARD_FOCUS_CLASSES = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent";

interface Props {
  checked: boolean;
  className?: string;
}

/**
 * Selection indicator for a row or card in select mode. Purely presentational:
 * the row/card owns the click (see `ItemRow`), so this never nests a button
 * inside a clickable surface. Flat by design: solid accent fill + 1px outline,
 * no raised/inset shadow (an embossed checkbox competes with the row's tint).
 */
export default function SelectionCheck({ checked, className = "" }: Props) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none w-4 h-4 rounded-chip border flex-shrink-0 flex items-center justify-center transition-colors ${
        checked
          ? "bg-accent border-accent"
          : "bg-transparent border-strong/60"
      } ${className}`}
    >
      <svg viewBox="0 0 16 16" width={11} height={11} fill="none" aria-hidden className="text-on-accent">
        <path
          d="M3.2 8.4l3.1 3.1 6.5-6.9"
          pathLength={1}
          strokeDasharray="1 1"
          strokeDashoffset={checked ? 0 : 1}
          className={`transition-[stroke-dashoffset,opacity] ${checked ? "duration-fast opacity-100" : "duration-press opacity-0"}`}
          stroke="currentColor"
          strokeWidth={2.1}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function CoverSelection({ checked }: { checked: boolean }) {
  return <div className="absolute left-2 top-2 z-10 rounded-chip bg-surface"><SelectionCheck checked={checked} /></div>;
}
