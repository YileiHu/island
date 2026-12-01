import type { ReactNode } from "react";

interface Props {
  /** `control` for inline rows / slots; `card` for card-shaped panels. */
  shape?: "control" | "card";
  /** Renders a real button and adds hover / focus feedback. */
  onClick?: () => void;
  /** Accessible name for the button form (icon-only slots need it). */
  label?: string;
  className?: string;
  children?: ReactNode;
}

/** Fallbacks for themes where SVG geometry `rx` is not read from CSS. */
const RADIUS_FALLBACK = { control: 8, card: 12 } as const;

/**
 * Shared dashed placeholder surface: empty add slots, empty text blocks and
 * blank cards all use this border language. The border is drawn as an SVG
 * stroke so the dash length/gap is under our control (CSS `dashed` borders
 * only follow the browser's dense pattern). The season poster's dashed circle
 * is a one-off shape and must not use this component.
 */
export default function DashedCard({
  shape = "control",
  onClick,
  label,
  className = "",
  children,
}: Props) {
  const radius = shape === "card" ? "var(--radius-card)" : "var(--radius-control)";
  const classes = [
    "relative",
    shape === "card" ? "rounded-card" : "rounded-control",
    onClick
      ? "group/dashed cursor-pointer hover:bg-hover/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/60"
      : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const content = (
    <>
      {children}
      <svg
        aria-hidden
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible text-strong/60 transition-colors group-hover/dashed:text-strong"
        fill="none"
      >
        <rect
          x="0.5"
          y="0.5"
          width="100%"
          height="100%"
          rx={RADIUS_FALLBACK[shape]}
          ry={RADIUS_FALLBACK[shape]}
          style={{
            width: "calc(100% - 1px)",
            height: "calc(100% - 1px)",
            rx: radius,
            ry: radius,
          }}
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="6 4"
        />
      </svg>
    </>
  );

  if (onClick) {
    return (
      <button type="button" aria-label={label} onClick={onClick} className={classes}>
        {content}
      </button>
    );
  }
  return <div className={classes}>{content}</div>;
}
