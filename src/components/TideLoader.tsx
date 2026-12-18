import { useId } from "react";
import { useTidePhase } from "../lib/useTidePhase";
import { useT } from "../i18n";
import "./tide.css";

export function Tide({ width }: { width: number }) {
  const id = useId();
  return (
    <svg aria-hidden="true" width={width} height={width * 2 / 3} viewBox="0 0 48 32" className="text-[var(--accent-text)]">
      <defs>
        <linearGradient id={id} x1="0" x2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor="currentColor" stopOpacity="0" />
          <stop offset=".16" stopColor="currentColor" />
          <stop offset=".84" stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
        <mask id={id + "-mask"} style={{ maskType: "alpha" }}>
          {[0, 1, 2].map(i => (
            <g key={i} transform={`translate(0 ${8 + 8 * i})`}>
              <path className="island-tide-wave" style={{ animationDelay: `${i * 180 - 1600}ms` }}
                d="M-32 0 q8 -5 16 0 t16 0 16 0 16 0 16 0 16 0"
                fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </g>
          ))}
        </mask>
      </defs>
      <g mask={`url(#${id}-mask)`} fill={`url(#${id})`}>
        {[1, 0.6, 0.3].map((opacity, i) => (
          <rect key={i} x={i * 5} y={4 + i * 8} width={48 - i * 10} height="8" opacity={opacity} />
        ))}
      </g>
    </svg>
  );
}

interface Props {
  label?: string;
  scene?: "module" | "document" | "dialog";
  className?: string;
}

export default function TideLoader({ label, scene = "document", className = "" }: Props) {
  const { t } = useT();
  const phase = useTidePhase();
  const message = label ?? t["loading.default"];
  const text = phase === "label" ? message : phase === "preparing" ? t["loading.preparing"]
    : phase === "waiting" ? t["loading.waiting"] : null;
  const width = scene === "module" ? 48 : scene === "dialog" ? 30 : 36;
  return (
    <div role="status" className={`flex flex-col items-center justify-center gap-3 text-center text-caption text-tertiary ${className}`}>
      <div style={{ height: width * 2 / 3 }}>
        {phase !== "blank" && <div className="motion-fade"><Tide width={width} /></div>}
      </div>
      <div className="min-h-5">
        {text && <span key={phase} className="motion-fade">{text}</span>}
      </div>
    </div>
  );
}
