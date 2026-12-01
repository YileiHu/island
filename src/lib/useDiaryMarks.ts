import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { useToast } from "./toast";

/**
 * Starred diary dates for the configured diary vault. The set is only kept
 * while the vault is unlocked: locking clears it (marks are metadata, but the
 * IPC that reads them requires an unlocked private vault). Toggles are
 * optimistic; a failed write re-reads the sidecar so concurrent marks cannot
 * leave the UI out of sync.
 */
export default function useDiaryMarks(vaultPath: string, ready: boolean) {
  const { t } = useT();
  const showToast = useToast();
  const [starred, setStarred] = useState<Set<string>>(() => new Set());
  const starredRef = useRef(starred);
  starredRef.current = starred;
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const vaultRef = useRef(vaultPath);
  vaultRef.current = vaultPath;

  useEffect(() => {
    if (!ready || !vaultPath) {
      setStarred(new Set());
      return;
    }
    let cancelled = false;
    void window.prism
      .getDiaryMarks(vaultPath)
      .then((result) => {
        if (!cancelled && readyRef.current) {
          setStarred(new Set(result.dates));
        }
      })
      .catch(() => {
        if (!cancelled && readyRef.current) setStarred(new Set());
      });
    return () => {
      cancelled = true;
    };
  }, [vaultPath, ready]);

  const setStar = useCallback(
    async (date: string, star: boolean) => {
      const vault = vaultRef.current;
      if (!readyRef.current || !vault) return;
      if (starredRef.current.has(date) === star) return;
      const previous = starredRef.current;
      const optimistic = new Set(previous);
      if (star) optimistic.add(date);
      else optimistic.delete(date);
      starredRef.current = optimistic;
      setStarred(optimistic);
      try {
        const result = await window.prism.setDiaryMark(vault, date, star);
        if (vaultRef.current === vault && readyRef.current) {
          const next = new Set(result.dates);
          starredRef.current = next;
          setStarred(next);
        }
      } catch {
        if (vaultRef.current !== vault || !readyRef.current) return;
        try {
          const fresh = await window.prism.getDiaryMarks(vault);
          const next = new Set(fresh.dates);
          starredRef.current = next;
          setStarred(next);
        } catch {
          starredRef.current = previous;
          setStarred(previous);
        }
        showToast(t["common.actionFailed"], "error");
      }
    },
    [showToast, t],
  );

  const toggle = useCallback(
    (date: string) => setStar(date, !starredRef.current.has(date)),
    [setStar],
  );

  return { starred, setStar, toggle };
}
