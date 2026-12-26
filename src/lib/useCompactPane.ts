import { useRef } from "react";
import { useElementSize } from "../components/useElementSize";

/**
 * Pane-width breakpoint shared by the settings and changelog pages. Keeps the
 * last visible width: parked system tabs stay mounted under `display: none`,
 * where the observer reports width 0, and treating that as compact makes the
 * page flash its narrow layout for a frame when the tab is shown again.
 */
export function useCompactPane(threshold = 760) {
  const [ref, { width }] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const compact = useRef(false);
  if (width > 0) compact.current = width < threshold;
  return [ref, compact.current] as const;
}
