import { shiftLightness } from "./themeColor";
import type { ColorModeName } from "./themes";

// Mist Isle's falloff keeps the inner lines crisp before easing out.
export function taper(position: number, start = 0.5, floor = 0.15): number {
  const outer = Math.max(0, (position - start) / (1 - start));
  return 1 - (1 - floor) * outer ** 2;
}

/** One optical axis for the glass, the reflected light and its diffusion.
 * The gradient runs along the tangent at the lit part of the 179-unit rim. */
export function arcLightSvg(mode: ColorModeName, accent: string): string {
  const dark = mode === "dark";
  const glass = shiftLightness(accent, dark ? 0.08 : -0.06, 0.28);
  const edge = shiftLightness(accent, dark ? 0.17 : 0.04, 0.86);
  const glint = shiftLightness(accent, dark ? 0.34 : 0.32, 0.35);
  const flare = shiftLightness(accent, dark ? 0.06 : 0.1, 1.18);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="300" viewBox="-464 -319 520 300" fill="none">
    <defs>
      <linearGradient id="rim" gradientUnits="userSpaceOnUse" x1="-234" y1="-61" x2="51" y2="-247">
        <stop stop-color="${glass}" stop-opacity="0"/>
        <stop offset=".24" stop-color="${glass}" stop-opacity=".68"/>
        <stop offset=".39" stop-color="${edge}"/>
        <stop offset=".48" stop-color="${glint}"/>
        <stop offset=".57" stop-color="${edge}"/>
        <stop offset=".78" stop-color="${glass}" stop-opacity=".58"/>
        <stop offset="1" stop-color="${glass}" stop-opacity=".1"/>
      </linearGradient>
      <radialGradient id="light" gradientUnits="userSpaceOnUse" cx="-98" cy="-150" r="165">
        <stop stop-color="${flare}"/>
        <stop offset=".32" stop-color="${flare}" stop-opacity=".68"/>
        <stop offset=".7" stop-color="${flare}" stop-opacity=".14"/>
        <stop offset="1" stop-color="${flare}" stop-opacity="0"/>
      </radialGradient>
      <filter id="mist" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="17"/></filter>
      <filter id="soft"><feGaussianBlur stdDeviation="5"/></filter>
    </defs>
    <g stroke="url(#light)" opacity="${dark ? 0.88 : 0.65}">
      <circle r="179" stroke-width="52" opacity=".26" filter="url(#mist)"/>
      <circle r="179" stroke-width="10" opacity=".46" filter="url(#soft)"/>
      <circle r="179" stroke-width="2.4" opacity=".4"/>
    </g>
    <g stroke="url(#rim)">
      <g filter="url(#soft)">
        <circle r="223" stroke-width="10" opacity=".09"/>
        <circle r="188" stroke-width="16" opacity=".12"/>
        <circle r="142" stroke-width="14" opacity=".12"/>
        <circle r="104" stroke-width="3" opacity=".12"/>
      </g>
      <circle r="210" opacity=".24"/>
      <circle r="179" stroke-width="1.1" opacity=".74"/>
      <circle r="176" stroke-width=".6" opacity=".45"/>
      <circle r="169" stroke-width="2" opacity=".23"/>
      <circle r="134" stroke-width=".9" opacity=".42"/>
    </g>
  </svg>`;
}
