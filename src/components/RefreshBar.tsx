import "./refreshBar.css";

export default function RefreshBar({ label, progress = null, overlay = false }: { label: string; progress?: number | null; overlay?: boolean }) {
  return (
    <div className={`h-0.5 shrink-0 overflow-hidden bg-accent/10 ${overlay ? "pointer-events-none absolute inset-x-0 top-0 z-10" : ""}`} role="progressbar" aria-label={label} aria-valuenow={progress ?? undefined}>
      <div className={`h-full rounded-full bg-accent ${progress === null ? "island-refresh" : "transition-[width] duration-150"}`}
        style={{ width: progress === null ? "36%" : progress + "%" }} />
    </div>
  );
}
