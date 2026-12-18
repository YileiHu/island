import { useRef, type ReactNode } from "react";
import { useFlip } from "../lib/useFlip";

/** Short list whose moved rows settle with FLIP; rows set `data-flip-id`. */
export default function FlipList({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLUListElement>(null);
  useFlip(ref);
  return <ul ref={ref} className={`relative ${className}`}>{children}</ul>;
}
