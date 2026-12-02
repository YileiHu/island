import { useEffect, useState } from "react";
import { normalizePath } from "./paths";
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
  const [adjacent, setAdjacent] = useState<DiaryAdjacentResult>(EMPTY);

  useEffect(() => {
    setAdjacent(EMPTY);
    if (!vaultPath || !date) return;
    let cancelled = false;
    const load = async () => {
      try {
        const result = await window.desktop.getDiaryAdjacent(vaultPath, date);
        if (!cancelled) setAdjacent(result);
      } catch {
        if (!cancelled) setAdjacent(EMPTY);
      }
    };
    void load();
    const unsubscribe = window.desktop.onVaultUpdated((changed) => {
      if (normalizePath(changed) === normalizePath(vaultPath)) void load();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [vaultPath, date]);

  return adjacent;
}
