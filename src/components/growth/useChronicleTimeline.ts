import { useCallback, useEffect, useRef, useState } from "react";
import { localDateFromStamp } from "../../lib/dates";
import type { GrowthSnapshot } from "../../shared/models";

function indexTimeline(rows: GrowthSnapshot[]) {
  const years = new Set<number>();
  const upgrades = new Map<number, number>();
  const levels = new Map<number, number>();
  // IPC returns chronological rows. The first record in January must still
  // compare with the last known level from the preceding year.
  for (const row of rows) {
    const year = Number(localDateFromStamp(row.takenAt).slice(0, 4));
    years.add(year);
    const previous = levels.get(row.capabilityId);
    if (previous !== undefined && row.level > previous) {
      upgrades.set(year, (upgrades.get(year) ?? 0) + 1);
    }
    levels.set(row.capabilityId, row.level);
  }
  return { rows, years, upgrades };
}

type Timeline = ReturnType<typeof indexTimeline>;

/** Owned by GrowthView, outside the keyed subpage. No diary data lives here. */
export function useChronicleTimeline(enabled: boolean, selected: boolean, version: number) {
  const [data, setData] = useState<Timeline | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setFailed(false);
    setAttempt(n => n + 1);
  }, []);
  const pending = useRef<{ version: number; read: Promise<Timeline> } | null>(null);
  const cachedVersion = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || cachedVersion.current === version) return;
    // Warm once during idle. Later writes are revalidated on demand, without
    // clearing the displayed snapshot or making a request on every tab click.
    if (!selected && cachedVersion.current !== null) return;
    let cancelled = false;
    const load = () => {
      const request = pending.current?.version === version ? pending.current : {
        version,
        read: window.desktop.getGrowthTimeline().then(indexTimeline),
      };
      pending.current = request;
      request.read.then(result => {
        if (cancelled) return;
        cachedVersion.current = version;
        setData(result);
        setFailed(false);
      }, () => {
        if (!cancelled && selected) setFailed(true);
      }).finally(() => {
        if (pending.current === request) pending.current = null;
      });
    };
    const immediate = selected || pending.current?.version === version;
    const idle = immediate ? undefined : window.requestIdleCallback(load, { timeout: 1200 });
    if (immediate) load();
    return () => {
      cancelled = true;
      if (idle !== undefined) window.cancelIdleCallback(idle);
    };
  }, [enabled, selected, version, attempt]);

  return { data, failed, retry };
}
