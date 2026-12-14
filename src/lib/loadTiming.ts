// User Timing stays local. Names never contain titles, paths or document data.
export function startLoad(stage: string) {
  const start = performance.now();
  return () => {
    const name = "island:" + stage;
    if (performance.getEntriesByName(name, "measure").length >= 100) performance.clearMeasures(name);
    performance.measure(name, { start });
  };
}
