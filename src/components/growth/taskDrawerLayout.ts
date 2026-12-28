export function computeDeskLayout(width: number, height: number, resting: "peek" | "collapsed", withPen: boolean) {
  const sideBySide = width >= 880;
  const narrow = width > 0 && !sideBySide;
  const edge = Math.round(Math.min(36, Math.max(12, (width - 480) / 25)));
  const top = Math.round(Math.min(32, edge, Math.max(12, (height - 360) / 15)));
  const bottom = top + 8;
  const gap = Math.min(36, edge + 8);
  // Borrow equally from the two outside margins. The pen and the drawer
  // grip share the gap, leaving the writing area unchanged in both axes.
  const clearance = 18; // 12px of exposed grip plus 6px of breathing room.
  const room = gap + 2 * (edge - 8) - clearance;
  // The capped pen is about 12 times as long as its loop is wide.
  const penWidth = withPen && sideBySide && height >= 400
    ? Math.min(44, room, Math.floor((height - top - bottom) * .7 / 12))
    : 0;
  const shift = Math.max(0, Math.ceil((penWidth + clearance - gap) / 2));
  const gutter = edge - shift;
  const peekWidth = width ? Math.round(Math.min(380, Math.max(320, width * 0.31))) : 352;
  // Keep a clickable strip of the desk on the left, even in a narrow split.
  const reveal = Math.min(64, Math.max(32, width - gutter - 328));
  const fullWidth = Math.max(0, width - gutter - reveal);
  // Always size the book for the side-by-side layout. Tucking the tray away
  // only recenters the book. On narrow desks the tray is an overlay.
  const reserve = narrow ? 0 : peekWidth + gap + 2 * shift;
  return {
    narrow,
    penWidth,
    page: {
      marginRight: reserve,
      paddingInline: gutter,
      paddingTop: top,
      paddingBottom: bottom,
      transform: reserve && resting === "collapsed" ? `translateX(${Math.round((reserve - penWidth) / 2)}px)` : "none",
    },
    tray: { gutter, top, peekWidth, fullWidth },
  };
}

// Only the scrollport extends into the drawer's p-4. Keep the actual rows
// and controls as wide as the non-scrolling parent, including their hover fill.
export const taskContentScroll =
  "-mx-4 grid min-h-0 min-w-0 grid-cols-[min(100%,100cqw)] auto-rows-max content-start justify-center overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable_both-edges]";

// The title keeps its own line. Let the two labels wrap in a narrow inspector.
export const taskInlineFields =
  "grid max-w-sm grid-cols-[repeat(auto-fit,minmax(min(100%,156px),1fr))] items-center gap-2 pt-2";
