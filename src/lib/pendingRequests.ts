// Share only unfinished work. Clearing the map lets a refresh start immediately.
export function sharePending<T>(pending: Map<string, Promise<T>>, key: string, load: () => Promise<T>) {
  const existing = pending.get(key);
  if (existing) return existing;
  const job = load().finally(() => {
    if (pending.get(key) === job) pending.delete(key);
  });
  pending.set(key, job);
  return job;
}
