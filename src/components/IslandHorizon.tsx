import * as React from "react";

/** The engraved map in the note index and on the startup chart. */
export function ChartCoastline({ className }: { className?: string }) {
  return (
    <svg aria-hidden focusable="false" className={className} viewBox="0 0 440 252" fill="none" stroke="currentColor" strokeLinejoin="round" strokeLinecap="round">
      <g opacity=".48" strokeWidth=".8">
        <path d="M0 50H440M0 114H440M0 178H440M0 242H440M30 0V252M94 0V252M158 0V252M222 0V252M286 0V252M350 0V252M414 0V252" />
        <path d="M94 114 410 0M94 114 440 176M94 114 254 252M94 114 38 252" />
        <circle cx="94" cy="114" r="58" strokeDasharray="1 4" />
      </g>
      <g strokeWidth="1.3">
        <path d="M448 37q-18 14-20 27l-11 5-2 13-16 3-10 19-10 4-7 16-20 7-5 13-26 3-5 8-21-3-14 9-17-2-11 11-19 6-9 17-17 4-3 16-16 6-7 18-21 6-8 14"/>
        <path d="M450 60l-14 14-1 15-26 4-13 19-11 4-3 15-23 6-4 16-27 2-8 9-26-3-9 7-14-1-16 12-17 6-4 18-19 4-1 12-16 8-8 17-20 10"/>
        <path d="M447 85q-4 16-32 17l-21 25-5 12-21 7-8 17-29 1-9 11-25-3-20 6-28 15-12 20-14 3-15 17-9 21"/>
        <path d="M441 109q-22 1-39 32t-65 36l-12 11-23-3-21 9-14 7-28 30-18 4-4 20"/>
        <path d="M350 251q-20-9-5-28l28-12 5-15 38-5 20-20M371 253l-8-15 27-18 5-14 48-5"/>
        <path d="m293 112-9-6-22 9-3 11 16 2 6-7 9-1zM247 126l-11 3 6 6 5-3zM188 166l-15 3-4 9 9-2 11-7z"/>
      </g>
      <path d="M4 215Q105 235 149 157T261 81T391 15" strokeWidth="2" strokeDasharray="4 6" />
      <g fill="currentColor"><circle cx="149" cy="157" r="4" /><circle cx="261" cy="81" r="4" /></g>
    </svg>
  );
}

/** Overlay the same bounds as IslandHorizon to keep the beam in the lantern. */
export function IslandBeacon({ className, beamClassName, reflectionClassName }: {
  className: string;
  beamClassName?: string;
  reflectionClassName?: string;
}) {
  const id = React.useId();
  return (
    <svg viewBox="0 0 400 128" aria-hidden focusable="false" className={className}>
      <defs>
        <radialGradient id={id}>
          <stop stopColor="currentColor" stopOpacity=".85" />
          <stop offset=".34" stopColor="currentColor" stopOpacity=".38" />
          <stop offset=".72" stopColor="currentColor" stopOpacity=".06" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-ray`}>
          <stop stopColor="currentColor" stopOpacity=".65" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path className={beamClassName} fill={`url(#${id}-ray)`} d="M175 34 339 4 339 56 175 37Z" />
      <circle cx="174.5" cy="35.5" r="17" fill={`url(#${id})`} />
      <circle cx="174.5" cy="35.5" r="2.8" fill="var(--glint)" />
      <path className={reflectionClassName} d="M165 97h19m-14 6h9m-12 6h15m-10 6h5"
        stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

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
