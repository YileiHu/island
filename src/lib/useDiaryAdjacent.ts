import { useEffect, useState } from "react";
import type { DiaryAdjacentResult } from "../shared/models";

const EMPTY: DiaryAdjacentResult = { previous: null, next: null };

/**
 * Adjacent existing diary entries around one date (skipping days without a
 * written entry). Re-reads when the diary vault reports external changes so
 * the toolbar arrows never point at a date that was just moved or deleted.
 */
export default function useDiaryAdjacent(
  vaultPath: string,
  date: string | null,
): DiaryAdjacentResult {
  const [adjacent, setAdjacent] = useState<{ vaultPath: string; date: string; result: DiaryAdjacentResult } | null>(null);

  useEffect(() => {
    setAdjacent(null);
    if (!vaultPath || !date) return;
    let version = 0;
    const load = async () => {
      const request = ++version;
      try {
        const result = await window.desktop.getDiaryAdjacent(date);
        if (request === version) setAdjacent({ vaultPath, date, result });
      } catch {
        if (request === version) setAdjacent(null);
      }
    };
    void load();
    const unsubscribe = window.desktop.onVaultUpdated((sourceId) => {
      if (sourceId === "diary") void load();
    });
    return () => {
      version++;
      unsubscribe();
    };
  }, [vaultPath, date]);

  return adjacent?.vaultPath === vaultPath && adjacent.date === date ? adjacent.result : EMPTY;
}
