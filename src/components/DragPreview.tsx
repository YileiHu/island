import type { ReactNode } from "react";

interface Props {
  children: ReactNode;
  className?: string;
  /**
   * Tabs keep their pill silhouette, list rows use the control radius, and
   * card-shaped content (image tiles) uses the card radius — clipped so an
   * inner radius can never poke past the frame.
   */
  shape?: "row" | "pill" | "card";
}

// One chrome for every drag preview: same accent edge, elevated surface,
// shadow and opacity. Callers keep their own content/layout inside.
export default function DragPreview({ children, className = "", shape = "row" }: Props) {
  const radius =
    shape === "pill" ? "rounded-pill" : shape === "card" ? "rounded-card overflow-hidden" : "rounded-control";
  return (
    <div
      data-glass-surface="drag"
      data-glass-border="accent"
      className={`border-2 border-[var(--accent)] bg-elevated shadow-drag ${radius} ${className}`}
    >
      {children}
    </div>
  );
}
