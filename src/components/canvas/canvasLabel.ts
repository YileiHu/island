export function canvasTintBackground(color?: string) {
  return color ? `color-mix(in srgb, ${color} 14%, rgb(var(--c-surface)))` : undefined;
}

export function canvasLabelClass(selected = false): string {
  return `select-none rounded-card border bg-surface px-1.5 py-0.5 text-caption shadow-popover ${selected ? "border-[var(--accent)] text-primary" : "border-line/60 text-secondary"}`;
}
