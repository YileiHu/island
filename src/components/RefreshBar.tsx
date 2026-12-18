import { useAnimatedMount } from "../lib/useAnimatedMount";
import "./refreshBar.css";

interface Props {
  label: string;
  progress?: number | null;
  overlay?: boolean;
  active?: boolean;
}

export default function RefreshBar({ label, progress = null, overlay = false, active = true }: Props) {
  const { mounted, exiting } = useAnimatedMount(active);
  if (!mounted) return null;
  const percent = progress !== null && Number.isFinite(progress)
    ? Math.min(100, Math.max(0, progress))
    : null;
  return (
    <div
      role="progressbar"
      aria-hidden={exiting}
      aria-label={label}
      aria-valuenow={percent ?? undefined}
      className={`h-0.5 shrink-0 overflow-hidden bg-accent/10 ${exiting ? "motion-exit" : "motion-overlay"} ${overlay ? "pointer-events-none absolute inset-x-0 top-0 z-10" : ""}`}
    >
      <div
        className={`h-full rounded-full bg-accent ${percent === null ? "island-refresh" : "origin-left transition-transform duration-fast"}`}
        style={percent === null ? { width: "36%" } : { transform: `scaleX(${percent / 100})` }}
      />
    </div>
  );
}
