import { useLayoutEffect, useRef } from "react";

/** Aligns a single highlight to the selected button in a positioned track. */
export function useSlidingThumb(value: string | number | null) {
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const placeRef = useRef<((slide: boolean) => void) | null>(null);
  const previousValue = useRef(value);

  useLayoutEffect(() => {
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!track || !thumb) return;

    let active: HTMLButtonElement | null = null;
    let lastBounds = "";
    const place = (slide: boolean) => {
      const next = track.querySelector<HTMLButtonElement>(
        ':scope > button[aria-pressed="true"], :scope > button[aria-selected="true"]',
      );
      if (next !== active) {
        if (active) resize.unobserve(active);
        if (next) resize.observe(next);
        active = next;
      }
      if (!next || !next.offsetWidth || !track.offsetWidth) {
        thumb.hidden = true;
        return;
      }

      // Keep fractional widths and convert from the modal's scaled viewport
      // coordinates back to the track's unscaled layout coordinates.
      const trackBox = track.getBoundingClientRect();
      const buttonBox = next.getBoundingClientRect();
      const trackSize = getComputedStyle(track);
      const scaleX = trackBox.width / parseFloat(trackSize.width);
      const scaleY = trackBox.height / parseFloat(trackSize.height);
      const left = (buttonBox.left - trackBox.left) / scaleX - track.clientLeft + track.scrollLeft;
      const top = (buttonBox.top - trackBox.top) / scaleY - track.clientTop + track.scrollTop;
      const transform = `translate(${left.toFixed(3)}px, ${top.toFixed(3)}px)`;
      const width = `${(buttonBox.width / scaleX).toFixed(3)}px`;
      const height = `${(buttonBox.height / scaleY).toFixed(3)}px`;
      const bounds = `${transform}|${width}|${height}`;
      if (!thumb.hidden && lastBounds === bounds) return;
      lastBounds = bounds;

      thumb.toggleAttribute("data-slide", slide && !thumb.hidden);
      thumb.style.transform = transform;
      thumb.style.width = width;
      thumb.style.height = height;
      thumb.hidden = false;
    };

    const resize = new ResizeObserver(() => place(false));
    resize.observe(track);
    placeRef.current = place;
    return () => {
      resize.disconnect();
      placeRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    placeRef.current?.(previousValue.current !== value);
    previousValue.current = value;
  });

  return { trackRef, thumbRef };
}
