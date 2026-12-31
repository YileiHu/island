import { CompassDial } from "./IslandBrand";
import desk from "./Desk.module.css";
import "./tide.css";

interface SpinnerProps {
  size?: number;
  className?: string;
}

export default function Spinner({ size = 14, className = "" }: SpinnerProps) {
  return (
    <span aria-hidden className={`${desk.materials} island-compass ${className}`} style={{ width: size, height: size }}>
      <CompassDial className="size-full" needleClassName="island-needle" />
    </span>
  );
}
