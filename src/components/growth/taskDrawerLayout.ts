// Only the scrollport extends into the drawer's p-4. Keep the actual rows
// and controls as wide as the non-scrolling parent, including their hover fill.
export const taskContentScroll =
  "-mx-4 grid min-h-0 min-w-0 grid-cols-[min(100%,100cqw)] auto-rows-max content-start justify-center overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable_both-edges]";

// Align title / date / capability / add with search / domain / grouping / select.
export const taskInlineFields = "grid-cols-[minmax(0,1fr)_152px_160px_auto]";
