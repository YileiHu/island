import { useId } from "react";
import IslandHorizon from "../IslandHorizon";
import desk from "./TodayDesk.module.css";
import tray from "./GrowthTaskDrawer.module.css";

export function DeskDetails() {
  const id = useId();
  return (
    <div aria-hidden className={desk.windowLight}>
      <svg viewBox="0 0 380 256" fill="currentColor" focusable="false">
        <defs>
          <g id={`${id}-shoot`}>
            <path d="M0 0Q63 0 123 46" stroke="currentColor" strokeWidth="3.5" fill="none" />
            <path d="M15 2Q34-33 77-24 52 6 15 2M32 6Q65 31 52 68 23 38 32 6M62 13Q85-8 132 10 88 27 62 13M82 22Q119 52 107 78 79 55 82 22M105 34Q146 36 170 72 123 62 105 34" />
          </g>
        </defs>
        <path d="M-40-8Q104 28 148 138M51 31Q121 38 232-14" stroke="currentColor" strokeWidth="7" fill="none" />
        <use href={`#${id}-shoot`} transform="translate(-38 20) rotate(62) scale(1.3)" />
        <use href={`#${id}-shoot`} transform="translate(84 58) rotate(31)" />
        <use href={`#${id}-shoot`} transform="translate(100 30) rotate(-6) scale(.82)" />
        <use href={`#${id}-shoot`} transform="translate(211 -9) rotate(9) scale(.92)" />
      </svg>
    </div>
  );
}

/** Scale the stroke with the viewBox. A non-scaling stroke and a normalized
 * dash length disagree on the length of the larger diary-date ellipse. */
export function InkCircle({ className }: { className: string }) {
  return (
    <svg aria-hidden focusable="false" className={`${desk.stroke} ${desk.circle} ${className}`}
      viewBox="0 0 28 24" preserveAspectRatio="none" fill="none" strokeWidth="1.55">
      <path d="M21 3C11-1 1 6 2 14S17 25 24 16C31 7 18 0 9 5"
        pathLength="1" stroke="currentColor" strokeLinecap="round" />
    </svg>
  );
}

/** The remaining total is always circled. Group counts pick up ink on hover. */
export function TaskCount({ count, total = false }: { count: number; total?: boolean }) {
  return (
    <span className={`relative inline-block min-w-5 text-center text-caption tabular-nums ${
      total ? tray.counter : "text-tertiary"
    }`}>
      {count}
      <InkCircle className={total ? desk.dayMark : tray.countMark} />
    </span>
  );
}

export function InkUnderline({ className }: { className: string }) {
  return (
    <svg aria-hidden focusable="false" className={`${desk.stroke} ${className}`}
      viewBox="0 0 220 8" preserveAspectRatio="none" fill="none">
      <path d="M2 6Q91 -1 218 4Q175 4 141 7" pathLength="1"
        vectorEffect="non-scaling-stroke" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** Printed in the unused foot of the sheet. The drawing never reserves a row
 * of task space, including while a disclosure or the quick entry is opening. */
export function SailingVignette() {
  return (
    <div aria-hidden className={tray.vignette}>
      <svg viewBox="0 0 320 132" preserveAspectRatio="xMidYMax meet" fill="none" stroke="currentColor"
        strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.3">
        <g stroke="var(--emphasis)">
          <circle cx="214" cy="54" r="23" fill="var(--emphasis)" fillOpacity=".2" />
          <path d="M183 50h22m6 0h6m5 10h30m-58 7h16m-22-8h9" />
        </g>
        <g fill="var(--accent-2-text)" stroke="none">
          <path opacity=".26" d="M9 83 45 68 62 73 84 61 107 74 133 81 167 74 201 80 253 55 268 62 280 59 317 81V88H9Z" />
          <path opacity=".39" d="M1 74 29 66 50 79 66 77 101 86H1ZM212 86 237 76 247 77 267 67 282 71 316 61V86Z" />
        </g>
        <path opacity=".48" d="M18 88h59m7 0h24m84 0h76m8 0h33M237 81l17-7m2-2 10-4M32 72l13 8m-17-6 10 6" />
        <path d="M72 41q5-3 9 3 2-7 9-7m8-11q5-1 7 3 2-5 6-5m-53 7q3 0 5 3 1-4 5-4" />
        <g fill="currentColor" strokeWidth=".9">
          <path d="M62 92h24l-6 3H66Zm11-3V69q-3 10-10 20Zm3-1V75l7 14Z" opacity=".6" />
          <path d="M151 19q-7-4-19 2l18 3ZM107 94q43 5 95-3l-13 10h-73Z" />
          <path d="M126 94l6-6h18l6 7Z" fill="var(--stock)" />
        </g>
        <path d="M151 17v79m-40-11 39 2m4-59 44 64m-82 5 22 2m-5-8h8" />
        <g fill="var(--stock)">
          <path d="M147 27Q129 59 103 81l44 3Q140 62 147 27Z" />
          <path d="M155 35q12 27 38 50l-37 4q6-29-1-54Z" />
        </g>
        <path fill="currentColor" opacity=".22" stroke="none"
          d="M145 36q-17 38-34 43l32 2q-5-13 2-45Zm15 20q14 26 30 28l-20 2q-7-12-10-30Z" />
        <path opacity=".72" strokeWidth="1" d="M122 67q12-2 21 2m-30 7q15-3 31 1m17-6q7-2 15-1m-15 9 22-2" />
        <path d="M19 99h22m12 0h39m6 5h88m4-2h22m16-4h35m6 0h15m-173 12h18m10 0h37m8-1h13m-72 7h28m8 0h10m-29 5h14" />
        <path stroke="var(--emphasis-line)" d="M199 93h41m-26 5h9m-6 6h18m-31 6h19m-10 5h6" />
        <path opacity=".5" d="M56 105h18m-6 6h33m-7 7h17m126-10h34m-31 6h10m-78 8h16" />
      </svg>
    </div>
  );
}

export function DiaryWatermark({ strength, className = desk.watermark }: { strength: number; className?: string }) {
  const id = useId();
  return (
    <div aria-hidden className={className} style={{ opacity: `calc(${strength} * var(--grain))` }}>
      <IslandHorizon className={`${desk.island} absolute inset-0 size-full`} />
      {/* Match IslandHorizon’s viewBox so the lamp stays in its window even
          when a short page limits the height of the panorama. */}
      <svg viewBox="0 0 400 128" className={desk.beacon}>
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
        <path className={desk.beam} fill={`url(#${id}-ray)`} d="M175 34 339 4 339 56 175 37Z" />
        <circle cx="174.5" cy="35.5" r="17" fill={`url(#${id})`} />
        <circle cx="174.5" cy="35.5" r="2.8" fill="var(--glint)" />
        <path className={desk.reflection} d="M165 97h19m-14 6h9m-12 6h15m-10 6h5"
          stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </div>
  );
}
