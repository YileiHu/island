import { createContext, useCallback, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { useAnimatedMount } from "../lib/useAnimatedMount";
import { useTidePhase } from "../lib/useTidePhase";
import { useT } from "../i18n";
import desk from "./Desk.module.css";
import IslandHorizon, { ChartCoastline, IslandBeacon } from "./IslandHorizon";
import Spinner from "./Spinner";
import "./tide.css";

// The inline version keeps just the silhouette at 18 × 12.
export function Tide({ width }: { width?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 72 48" width={width} height={width && width * 2 / 3}
      className="island-sail" fill="currentColor">
      <g className="island-hull">
        <path d="M33 3Q29 15 13 29L33 28ZM37 10Q43 19 56 30L37 28Z" />
        <path fill="var(--accent-2-text)" d="M10 32Q36 35 61 30L53 38H19Z" />
        {(!width || width > 21) && <>
          <path d="M35 1V34M35 3L13 30M37 9L58 30" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path fill="var(--emphasis-line)" d="M35 2L22 5L35 7Z" />
          <path fill="var(--glint)" opacity=".65" d="M30 14L19 27L28 26ZM40 17L50 28L41 26ZM19 34H48L22 35Z" />
        </>}
      </g>
      <path className="island-wake" fill="none" stroke="currentColor" strokeLinecap="round"
        strokeWidth={width && width <= 21 ? 3 : 1.8} d="M5 40H28M33 40H64M21 45H46" />
    </svg>
  );
}

function Seascape() {
  return (
    <div className="island-sea" aria-hidden>
      <div className="island-horizon">
        <IslandHorizon />
        <IslandBeacon className="island-light" beamClassName="island-beam" reflectionClassName="island-glimmer" />
      </div>
      <Tide />
    </div>
  );
}

function Book({ scene }: { scene: "note" | "pdf" | "diary" }) {
  return (
    <div aria-hidden className="island-book">
      <div className={`island-book-page island-left ${desk.stock}`}>
        {scene === "diary" ? (
          <svg className="w-3/4" viewBox="0 0 48 48" fill="currentColor">
            <path d="M27 5A17 17 0 1 0 40 30 16 16 0 0 1 27 5Z" />
            <path fill="var(--emphasis-line)" d="m33 8 2 6 6 2-6 2-2 6-2-6-6-2 6-2Zm9 14 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" />
          </svg>
        ) : <IslandHorizon className="w-[160%] max-w-none" />}
      </div>
      <div className={`island-book-page ${desk.stock}`}>
        {scene !== "pdf" && <>
          <span className="island-ink" />
          <svg className="island-pen" viewBox="0 0 40 40">
            <path d="M1 39 5 28 29 4Q37-3 39 5L37 10 12 35Z" fill="var(--cloth)" stroke="var(--accent-text)" />
            <path d="M1 39 5 28 12 35ZM7 26 10 23 17 30 14 33ZM27 6 29 4 36 11 34 13Z" fill="var(--foil)" />
            <path d="M1 39 7 33" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </>}
      </div>
      {scene === "pdf" && <div className={`island-book-page island-leaf ${desk.stock}`} />}
    </div>
  );
}

function Chart() {
  return (
    <div aria-hidden className={`island-chart ${desk.stock}`}>
      <ChartCoastline className="w-full" />
      <Spinner size={34} />
    </div>
  );
}

export type LoadingScene = "module" | "note" | "pdf" | "canvas" | "diary" | "dialog";

export function LoadingArtwork({ scene }: { scene: LoadingScene }) {
  return (
    <div className={`${desk.materials} island-artwork`} aria-hidden>
      {scene === "module" ? <div className="island-port"><Seascape /></div>
        : scene === "dialog" ? <Tide width={60} />
        : scene === "canvas" ? <Chart />
        : <Book scene={scene} />}
    </div>
  );
}

interface Props {
  label?: string;
  scene?: LoadingScene;
  className?: string;
}

function Indicator({ label, scene = "module", className = "", phase }: Props & {
  phase: ReturnType<typeof useTidePhase>;
}) {
  const { t } = useT();
  const message = label ?? t["loading.default"];
  const text = phase === "label" ? message : phase === "preparing" ? t["loading.preparing"]
    : phase === "waiting" ? t["loading.waiting"] : null;
  return (
    <div role="status" className={`flex flex-col items-center justify-center gap-3 text-center text-caption text-tertiary ${className}`}>
      <div className={scene === "dialog" ? "h-10" : scene === "module" ? "h-[108px]" : "h-[94px]"}>
        {phase !== "blank" && <LoadingArtwork scene={scene} />}
      </div>
      <div className="min-h-5">
        {text && <span key={phase} className="motion-fade">{text}</span>}
      </div>
    </div>
  );
}

export default function TideLoader(props: Props) {
  const phase = useTidePhase();
  return <Indicator {...props} phase={phase} className={`${props.className ?? ""} ${phase === "blank" ? "" : "motion-fade"}`} />;
}

// Only a non-interactive placeholder survives the handoff. The live content
// stays in its normal layout and can measure, focus and scroll immediately.
export function LoadingFade({ placeholder, children, className = "", contentClassName = "", pending = false }: {
  placeholder: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  pending?: boolean;
}) {
  const showing = placeholder != null;
  const { mounted, exiting } = useAnimatedMount(showing, "base");
  const [last, setLast] = useState(placeholder);
  useLayoutEffect(() => {
    if (showing || !mounted) setLast(placeholder);
  }, [showing, mounted, placeholder]);

  return (
    <div className={`relative ${className}`}>
      <div aria-busy={pending || showing || undefined}
        className={`${contentClassName} ${pending || showing ? "pointer-events-none opacity-0" : exiting ? "transition-opacity duration-base ease-in-out" : ""}`}>
        {children}
      </div>
      {mounted && (
        <div aria-hidden={exiting || undefined}
          className={`pointer-events-none absolute inset-0 z-10 overflow-clip transition-opacity duration-base ease-in-out ${exiting ? "opacity-0" : "motion-overlay"}`}>
          {exiting ? last : placeholder}
        </div>
      )}
    </div>
  );
}

// Lazy code, data and the read preview can suspend in consecutive commits.
// Report each wait to the same pane so the clock and artwork continue.
const PendingContext = createContext<((change: number) => void) | null>(null);

export function PendingContent() {
  const report = useContext(PendingContext);
  useLayoutEffect(() => {
    report?.(1);
    return () => report?.(-1);
  }, [report]);
  return null;
}

export function LoadingSurface({ scene, label, pending, placeholder, children, className, contentClassName = "size-full" }: Props & {
  pending?: boolean;
  placeholder?: ReactNode;
  children: ReactNode;
  contentClassName?: string;
}) {
  const [count, setCount] = useState(0);
  const report = useCallback((change: number) => setCount(n => n + change), []);
  const busy = pending || count > 0;
  const phase = useTidePhase(busy);
  return (
    <LoadingFade className={className} contentClassName={contentClassName} pending={busy}
      placeholder={phase === "blank" ? null : placeholder ?? <Indicator scene={scene} label={label} phase={phase} className="h-full" />}>
      <PendingContext value={report}>{children}</PendingContext>
    </LoadingFade>
  );
}
