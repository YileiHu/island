import * as React from "react";

/** A decorative panorama. All ink comes from the surrounding theme. */
export default function IslandHorizon({ className = "" }: { className?: string }) {
  const id = React.useId();
  const distance = React.useId();
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 400 128"
      className={`pointer-events-none select-none text-[var(--accent-text)] ${className}`}
    >
      <defs>
        {[id, distance].map((key) => (
          <linearGradient key={key} id={key} color={key === distance ? "var(--accent-2-text)" : "currentColor"}>
            <stop stopColor="currentColor" stopOpacity="0" />
            <stop offset=".22" stopColor="currentColor" />
            <stop offset=".78" stopColor="currentColor" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        ))}
      </defs>
      <circle cx="239" cy="53" r="32" fill="var(--emphasis-line)" opacity=".08" />
      <circle cx="239" cy="53" r="24" fill="var(--emphasis-line)" opacity=".53" />
      <g fill={`url(#${id})`}>
        <path fill={`url(#${distance})`} opacity=".23" d="M0 80 55 67 83 51 105 57 149 35 171 44 206 64 218 61 260 72 301 48 313 52 346 37 400 71V88H0Z" />
        <path opacity=".26" d="M0 68 34 57 71 75 104 61 152 79 196 77 226 84 259 78 299 59 330 69 364 53 400 64V88H0Z" />
        <path opacity=".5" d="M0 75 37 69 60 73 94 82 131 88H0ZM262 88 280 82 300 80 333 70 358 78 400 74V88Z" />
        <path opacity=".86" d="M66 92 93 86 103 79 127 76 153 62 168 60 176 57 193 64 207 76 220 78 229 85 260 92Z" />
      </g>
      <g fill="currentColor">
        <path d="M169 61 171 40H178L180 61ZM169 38H180V40H169ZM170 32 174.5 27 179 32ZM171 33H172.5V38H171ZM176.5 33H178V38H176.5Z" />
        <path d="M136 71 139 61 142 69ZM142 69 146 53 150 66ZM150 65 153 56 156 63ZM190 65 193 54 196 68Z" />
      </g>
      <g stroke="currentColor" strokeLinecap="round" fill="none">
        <path strokeWidth="1.6" opacity=".65" d="M107 27q5-1 9 4 4-6 10-6M125 18q4 0 6 3 3-4 7-4" />
        <path stroke="var(--accent-2-text)" opacity=".5" strokeWidth="1.5" d="M42 96h55m15 0h92m60 0h92M76 103h62m22 0h25m100 0h32M124 111h36" />
        <path stroke="var(--emphasis-line)" opacity=".65" strokeWidth="2" d="M221 96h37m-30 6h25m-31 6h19m-10 6h14m-12 6h5" />
      </g>
    </svg>
  );
}
