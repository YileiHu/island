import * as React from "react";
import { useT } from "../i18n";

export function CompassDial({ className, needleClassName }: { className: string; needleClassName: string }) {
  return (
    <svg aria-hidden className={className} viewBox="-16 -16 32 32" width="32" height="32" fill="none">
      <circle r="11" pathLength="24" stroke="currentColor" strokeWidth="1.6" strokeDasharray=".25 .75" opacity=".6" />
      <path d="M0 -12v3.5 M0 12v-3.5 M-12 0h3.5 M12 0h-3.5" stroke="currentColor" strokeWidth="1.2" />
      <g className={needleClassName}>
        <path d="M0 -11.8 2.6 0H-2.6Z" fill="var(--accent-text)" />
        <path d="M0 11.8 2.6 0H-2.6Z" fill="currentColor" />
        <path d="M0 -11.8 2.6 0 0 11.8Z" fill="var(--glint)" opacity=".38" />
      </g>
      <circle r="1.6" fill="var(--foil)" stroke="currentColor" strokeWidth=".8" />
    </svg>
  );
}

/** The compass stamped on the task binding and beside the wordmark. */
export function CompassRose({ className }: { className?: string }) {
  return (
    <svg aria-hidden data-compass="" className={className} viewBox="-16 -16 32 32" fill="none" stroke="currentColor" strokeWidth=".85">
      <circle r="10.5" />
      <circle r="8.5" strokeDasharray="1 2.338" />
      {[0, 90, 180, 270].map(angle => (
        <g key={angle} transform={`rotate(${angle})`}>
          <path d="M0-15 3-3 0 0-3-3Z" fill="var(--cloth, transparent)" />
          <path d="M0-15 3-3 0 0ZM3-3 8-8 5-2Z" fill="currentColor" stroke="none" />
        </g>
      ))}
      <circle r="1.8" fill="var(--cloth, transparent)" />
    </svg>
  );
}

export default function IslandBrand() {
  const { t } = useT();
  return (
    <span className="inline-flex min-w-0 select-none items-center gap-1.5 text-section font-semibold leading-none tracking-[.09em] text-primary [font-family:var(--font-display)]">
      <CompassRose className="size-6 shrink-0 text-[var(--accent-text)] [--cloth:transparent]" />
      <span className="truncate">{t["nav.brand"]}</span>
    </span>
  );
}
