import * as React from "react";
import IslandHorizon from "./IslandHorizon";

// Vite renders this into index.html before the renderer module graph loads.
// Keep it independent of browser APIs and React providers.
export default function SplashScreen({ tagline }: { tagline: React.ReactNode }) {
  return (
    <div className="island-splash" role="status">
      <div className="splash-art">
        <IslandHorizon className="splash-horizon" />
        <svg aria-hidden="true" viewBox="0 0 400 128" className="splash-lamp">
          <g fill="var(--emphasis-line)" className="splash-beacon">
            <circle cx="174.5" cy="35.5" r="12" opacity=".12" />
            <circle cx="174.5" cy="35.5" r="6" opacity=".28" />
            <circle cx="174.5" cy="35.5" r="2.6" />
          </g>
        </svg>
      </div>
      <div className="splash-title">ISLAND</div>
      <div className="splash-caption">{tagline}</div>
    </div>
  );
}
