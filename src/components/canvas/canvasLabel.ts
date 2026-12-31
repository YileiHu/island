import styles from "./CanvasSurface.module.css";

export function canvasTintBackground(color?: string) {
  return color ? `color-mix(in srgb, ${color} 14%, rgb(var(--c-surface)))` : undefined;
}

export function canvasLabelClass(selected = false): string {
  return `${styles.label} select-none rounded-chip border bg-surface px-2 py-0.5 text-caption ${selected ? "border-accent text-primary" : "border-line/60 text-secondary"}`;
}
