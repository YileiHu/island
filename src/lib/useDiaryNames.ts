import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { useToast } from "./toast";

/**
 * Display names for diary dates in the configured diary vault. Names are
 * presentation-only metadata: they never touch file names, dates or the note
 * index. Like starred dates they live in the vault's `.vault-meta` sidecar, so the
 * set is only kept while the vault is unlocked. Writes are optimistic; a
 * failed write re-reads the sidecar so concurrent renames cannot leave the UI
 * out of sync.
 */
export default function useDiaryNames(vaultPath: string, ready: boolean) {
  const { t } = useT();
  const showToast = useToast();
  const [names, setNames] = useState<Map<string, string>>(() => new Map());
  const namesRef = useRef(names);
  namesRef.current = names;
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const vaultRef = useRef(vaultPath);
  vaultRef.current = vaultPath;

  // Re-read the sidecar; also called after out-of-band date moves so the old
  // date's display name follows the entry.
  const reload = useCallback(async () => {
    const vault = vaultRef.current;
    if (!readyRef.current || !vault) return;
    try {
      const result = await window.desktop.getDiaryNames(vault);
      if (vaultRef.current !== vault || !readyRef.current) return;
      const next = new Map(Object.entries(result.names));
      namesRef.current = next;
      setNames(next);
    } catch {
      if (vaultRef.current !== vault || !readyRef.current) return;
      const empty = new Map<string, string>();
      namesRef.current = empty;
      setNames(empty);
    }
  }, []);

  useEffect(() => {
    if (!ready || !vaultPath) {
      const empty = new Map<string, string>();
      namesRef.current = empty;
      setNames(empty);
      return;
    }
    void reload();
  }, [vaultPath, ready, reload]);

  const setName = useCallback(
    async (date: string, name: string) => {
      const vault = vaultRef.current;
      if (!readyRef.current || !vault) return;
      const trimmed = name.trim();
      if ((namesRef.current.get(date) ?? "") === trimmed) return;
      const previous = namesRef.current;
      const optimistic = new Map(previous);
      if (trimmed) optimistic.set(date, trimmed);
      else optimistic.delete(date);
      namesRef.current = optimistic;
      setNames(optimistic);
      try {
        const result = await window.desktop.setDiaryName(vault, date, trimmed);
        if (vaultRef.current === vault && readyRef.current) {
          const next = new Map(Object.entries(result.names));
          namesRef.current = next;
          setNames(next);
        }
      } catch {
        if (vaultRef.current !== vault || !readyRef.current) return;
        try {
          const fresh = await window.desktop.getDiaryNames(vault);
          const next = new Map(Object.entries(fresh.names));
          namesRef.current = next;
          setNames(next);
        } catch {
          namesRef.current = previous;
          setNames(previous);
        }
        showToast(t["common.actionFailed"], "error");
      }
    },
    [showToast, t],
  );

  return { names, setName, reload };
}
