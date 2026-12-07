import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { useToast } from "./toast";
import { normalizePath } from "./paths";
import type { DiaryNamesResult } from "../shared/models";

const DIARY_NAMES_CHANGED = "diary:names-changed";

/**
 * Display names for diary dates in the configured diary vault. Names are
 * presentation-only metadata: they never touch file names, dates or the note
 * index. Like starred dates they live in the vault's `.vault-meta` sidecar, so the
 * set is only kept while the vault is unlocked. Successful writes update
 * every open surface for that vault.
 */
export default function useDiaryNames(vaultPath: string, ready: boolean) {
  const { t } = useT();
  const showToast = useToast();
  const [names, setNames] = useState<Map<string, string>>(() => new Map());
  const namesRef = useRef(names);
  const reloadId = useRef(0);
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const vaultRef = useRef(vaultPath);
  vaultRef.current = vaultPath;

  // Re-read the sidecar; also called after out-of-band date moves so the old
  // date's display name follows the entry.
  const reload = useCallback(async () => {
    const vault = vaultRef.current;
    if (!readyRef.current || !vault) return;
    const request = ++reloadId.current;
    try {
      const result = await window.desktop.getDiaryNames(vault);
      if (request !== reloadId.current || vaultRef.current !== vault || !readyRef.current) return;
      const next = new Map(Object.entries(result.names));
      namesRef.current = next;
      setNames(next);
    } catch {
      if (request !== reloadId.current || vaultRef.current !== vault || !readyRef.current) return;
      const empty = new Map<string, string>();
      namesRef.current = empty;
      setNames(empty);
    }
  }, []);

  useEffect(() => {
    if (!ready || !vaultPath) {
      reloadId.current++;
      const empty = new Map<string, string>();
      namesRef.current = empty;
      setNames(empty);
      return;
    }
    void reload();
    const onNamesChanged = (event: Event) => {
      const { vault, names: changed } = (event as CustomEvent<{ vault: string; names: DiaryNamesResult["names"] }>).detail;
      if (!readyRef.current || normalizePath(vault) !== normalizePath(vaultRef.current)) return;
      reloadId.current++;
      const next = new Map(Object.entries(changed));
      namesRef.current = next;
      setNames(next);
    };
    window.addEventListener(DIARY_NAMES_CHANGED, onNamesChanged);
    return () => window.removeEventListener(DIARY_NAMES_CHANGED, onNamesChanged);
  }, [vaultPath, ready, reload]);

  const setName = useCallback(
    async (date: string, name: string) => {
      const vault = vaultRef.current;
      if (!readyRef.current || !vault) return false;
      const trimmed = name.trim();
      if ((namesRef.current.get(date) ?? "") === trimmed) return true;
      try {
        const result = await window.desktop.setDiaryName(vault, date, trimmed);
        window.dispatchEvent(new CustomEvent(DIARY_NAMES_CHANGED, { detail: { vault, names: result.names } }));
        return true;
      } catch {
        if (vaultRef.current === vault && readyRef.current) {
          showToast(t["common.actionFailed"], "error");
        }
        return false;
      }
    },
    [showToast, t],
  );

  return { names, setName, reload };
}
