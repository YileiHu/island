import type { edgeGeometry } from "../lib/canvas/edgeGeometry";

export default function EdgeEnds({ ends, stroke, preview = false }: {
  ends: ReturnType<typeof edgeGeometry>["ends"];
  stroke: string;
  preview?: boolean;
}) {
  return ends.map((shape, index) => shape.d && (
    <path
      key={index}
      d={shape.d}
      transform={shape.transform}
      fill={shape.open ? "none" : stroke}
      stroke={shape.open ? stroke : "none"}
      strokeWidth={shape.outline}
      strokeLinejoin="round"
      strokeLinecap="round"
      pointerEvents={preview ? "none" : "all"}
      aria-hidden
    />
  ));
}
