import { CompassRose } from "./IslandBrand";
import { ChartCoastline } from "./IslandHorizon";
import desk from "./Desk.module.css";
import "./skeleton.css";

type Shape = "block" | "line" | "bookmark" | "cover" | "board";

export function Skeleton({ className = "", shape = "block" }: { className?: string; shape?: Shape }) {
  const illustrated = shape === "board" || shape === "cover";
  return (
    <div aria-hidden data-shape={shape} className={`island-skeleton ${illustrated ? desk.materials : "rounded-chip"} ${className}`}>
      {shape === "board" && <ChartCoastline className="absolute inset-0 size-full opacity-40" />}
      {shape === "cover" && <CompassRose className="absolute left-[38%] top-[29%] w-1/3 opacity-40 [--cloth:transparent]" />}
    </div>
  );
}

export function SkeletonRows({ count = 4, className = "" }: { count?: number; className?: string }) {
  return (
    <div className={`island-rows motion-fade ${className}`} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-3">
          <Skeleton shape="bookmark" className="w-3 h-3" />
          <Skeleton shape="line" className={i % 3 === 0 ? "h-3 w-2/5" : i % 3 === 1 ? "h-3 w-1/4" : "h-3 w-1/3"} />
          <Skeleton shape="line" className="ml-auto h-2.5 w-16 max-w-[20%]" />
        </div>
      ))}
    </div>
  );
}
