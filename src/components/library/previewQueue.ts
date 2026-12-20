// Keep queued work cancellable when the grid scrolls past a tile.
const pending = new Set<() => Promise<void>>();
let running = 0;

function drain() {
  while (running < 3 && pending.size) {
    const next = pending.values().next().value!;
    pending.delete(next);
    running++;
    void next().finally(() => {
      running--;
      drain();
    });
  }
}

export function schedulePreview(load: (cancelled: () => boolean) => Promise<void>) {
  let cancelled = false;
  const task = async () => {
    try { await load(() => cancelled); }
    catch { /* A missing reference leaves its title visible. */ }
  };
  pending.add(task);
  drain();
  return () => { cancelled = true; pending.delete(task); };
}
