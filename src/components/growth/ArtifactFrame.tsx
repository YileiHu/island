import type { ReactNode } from "react";

function cutCorners(cut: number) {
  const near = `${cut}px`;
  const far = `calc(100% - ${near})`;
  return `polygon(${near} 0, ${far} 0, 100% ${near}, 100% ${far}, ${far} 100%, ${near} 100%, 0 ${far}, 0 ${near})`;
}

// The outer cut is slightly larger to keep the diagonal gap even with the straight edges.
const frameClip = cutCorners(13);
const coverClip = cutCorners(10);

export default function ArtifactFrame({ children }: { children: ReactNode }) {
  return (
    <div className="relative w-full p-1 text-[var(--accent-text)]">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 border border-current opacity-30 transition-opacity group-hover:opacity-70 group-focus-visible:opacity-70 group-focus-within:opacity-100"
        style={{ clipPath: frameClip }}
      />
      {["left-0 top-0", "right-0 top-0 rotate-90", "bottom-0 right-0 rotate-180", "bottom-0 left-0 -rotate-90"].map(position => (
        <svg key={position} aria-hidden viewBox="0 0 32 32" fill="none" stroke="currentColor"
          className={`pointer-events-none absolute size-8 opacity-80 group-hover:opacity-100 ${position}`}>
          <path d="M.5 32V13L13 .5H32" />
        </svg>
      ))}
      <div className="aspect-[16/10] w-full overflow-hidden bg-[var(--content-card-bg)] motion-safe:[&>img]:transition-transform motion-safe:[&>img]:duration-slow motion-safe:group-hover:[&>img]:scale-[1.025]" style={{ clipPath: coverClip }}>
        {children}
      </div>
    </div>
  );
}
