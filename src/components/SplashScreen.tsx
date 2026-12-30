import * as React from "react";
import { CompassDial, CompassRose } from "./IslandBrand";
import IslandHorizon, { ChartCoastline, IslandBeacon } from "./IslandHorizon";

// This plate is printed at 600 × 360. The light sits at (273, 69) and the
// bottom of its island at (273, 129), in the same coordinates as the course.
function Passage() {
  const id = React.useId();
  return (
    <svg aria-hidden focusable="false" className="splash-course" viewBox="0 0 600 360" fill="none" stroke="currentColor">
      <defs>
        <path id={id} pathLength="600" d="M80 309C166 269 235 330 323 304S492 302 495 205Q497 151 421 156T327 142L292 131" />
      </defs>
      <g strokeWidth=".8" opacity=".42">
        <rect x="16" y="16" width="568" height="328" />
        <rect x="22" y="22" width="556" height="316" />
        <path d="M22 19H578M22 341H578M19 22V338M581 22V338" strokeDasharray="1 7" strokeWidth="4" />
      </g>
      <g opacity=".18" strokeWidth=".8">
        <path d="M22 69H578M22 141H578M22 285H578M58 22V338M130 22V338M202 22V144M418 22V144M490 22V338M562 22V338" />
        <path d="M22 223 130 285 202 338M130 285 22 177M130 285 118 22M130 285 51 22M130 285 289 22M130 285 221 22" />
        <circle cx="130" cy="285" r="51" strokeDasharray="1 4" />
      </g>
      <g strokeLinecap="round">
        <use href={`#${id}`} strokeDasharray="3 6" strokeWidth="1.5" opacity=".65" />
        <use className="splash-wake" href={`#${id}`} strokeWidth="2.5" />
        <g fill="var(--splash-sheet)" strokeWidth="1.8">
          <circle cx="323" cy="304" r="4" />
          <circle cx="495" cy="205" r="4" />
          <circle cx="292" cy="131" r="4" />
        </g>
      </g>
    </svg>
  );
}

// Vite also renders this before React, providers and the main stylesheet load.
export default function SplashScreen({ brand, tagline }: { brand: string; tagline: React.ReactNode }) {
  return (
    <div className="island-splash" role="status" aria-atomic="true">
      <div className="splash-folio">
        <div className="splash-sheet">
          <ChartCoastline className="splash-coast" />
          <Passage />
          <div className="splash-view">
            <IslandHorizon />
            <IslandBeacon className="splash-light" beamClassName="splash-beam" reflectionClassName="splash-glimmer" />
          </div>
          <div className="splash-name">{brand}</div>
          <div className="splash-message">{tagline}</div>
        </div>
        <div aria-hidden className="splash-compass">
          <div className="splash-rim">
            <CompassRose className="splash-rose" />
            <CompassDial className="splash-dial" needleClassName="splash-needle" />
          </div>
        </div>
      </div>
    </div>
  );
}
