import { useCallback, useEffect, useState } from "react";
import { isDiaryDate } from "../shared/diary";
import type { DiaryVaultState } from "../shared/models";
import { isSameOrInsidePath, pathLeafName } from "./paths";
import { useVaultLock } from "./vaultLock";
import type { WorkspaceTab } from "./workspace/types";

export type DiaryVaultStatus =
  | "loading"
  | "none"
  | "missing"
  | "not-private"
  | "key-missing"
  | "locked"
  | "ready";

const EMPTY_STATE: DiaryVaultState = {
  path: "",
  exists: false,
  private: false,
  locked: false,
  looksEncrypted: false,
};

// Views that read the diary state (settings section, growth subviews) unmount
// on navigation, and a hook-local null would flash the skeleton on every
// remount. The always-mounted growth shell keeps this cache current.
let cachedState: DiaryVaultState | null = null;

/** Read the configured diary store's state; refresh on lock/privacy changes. */
export function useDiaryVaultState(): {
  state: DiaryVaultState | null;
  loading: boolean;
  refresh: () => Promise<void>;
} {
  const { epoch } = useVaultLock();
  const [state, setState] = useState<DiaryVaultState | null>(() => cachedState);

  const refresh = useCallback(async () => {
    try {
      const next = await window.desktop.getDiaryVaultState();
      cachedState = next;
      setState(next);
    } catch {
      // Startup races are transient; keep the last known state.
      setState((prev) => {
        const next = prev ?? EMPTY_STATE;
        cachedState = next;
        return next;
      });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, epoch]);

  useEffect(() => {
    const onRefresh = () => { void refresh(); };
    window.addEventListener("focus", onRefresh);
    window.addEventListener("vaults-changed", onRefresh);
    const unsubscribe = window.desktop.onDiaryVaultChanged(() => { void refresh(); });
    return () => {
      window.removeEventListener("focus", onRefresh);
      window.removeEventListener("vaults-changed", onRefresh);
      unsubscribe();
    };
  }, [refresh]);

  return { state, loading: state === null, refresh };
}

export interface DiaryVault {
  status: DiaryVaultStatus;
  state: DiaryVaultState | null;
  vaultPath: string;
  vaultName: string;
  /** True once the main process answered (no more skeleton). */
  settingsReady: boolean;
  diaryReady: boolean;
  vaultMissing: boolean;
  notPrivate: boolean;
  keyMissing: boolean;
  locked: boolean;
  vaultLock: ReturnType<typeof useVaultLock>;
  refresh: () => Promise<void>;
}

export function useDiaryVault(): DiaryVault {
  const { state, loading, refresh } = useDiaryVaultState();
  const vaultLock = useVaultLock();
  const vaultPath = state?.path ?? "";

  let status: DiaryVaultStatus;
  if (loading) status = "loading";
  else if (!vaultPath) status = "none";
  else if (!state?.exists) status = "missing";
  else if (!state.private) status = state.looksEncrypted ? "key-missing" : "not-private";
  else if (state.locked) status = "locked";
  else status = "ready";

  return {
    status,
    state,
    vaultPath,
    vaultName: vaultPath ? pathLeafName(vaultPath) : "",
    settingsReady: !loading,
    diaryReady: status === "ready",
    vaultMissing: status === "missing",
    notPrivate: status === "not-private",
    keyMissing: status === "key-missing",
    locked: status === "locked",
    vaultLock,
    refresh,
  };
}

/**
 * A note tab belongs to the diary store when it was opened from the growth
 * archive or its absolute path is inside the configured diary root. The path
 * check also covers old/origin-less note links and restored tabs.
 */
export function isDiaryNoteTab(
  tab: WorkspaceTab | null | undefined,
  diaryVaultPath: string,
): boolean {
  if (!tab || tab.kind !== "note") return false;
  // The current store root is authoritative when known; `origin` is only a
  // fallback for the brief window before hydration/settings load. This keeps a
  // stale `origin: "diary"` tab from being treated as diary after the store
  // moved elsewhere.
  if (diaryVaultPath) return isSameOrInsidePath(diaryVaultPath, tab.path);
  return tab.origin === "diary";
}

/** Title for a restored diary tab, without depending on the note index. */
export function diaryTabTitle(notePath: string): string {
  const name = notePath.split(/[\\/]/).pop() ?? notePath;
  return name.replace(/\.md$/i, "");
}

/** The date encoded in a diary file name, or null for other note names. */
export function diaryDateFromPath(notePath: string): string | null {
  const name = notePath.split(/[\\/]/).pop() ?? "";
  const date = name.replace(/\.md$/i, "");
  return isDiaryDate(date) ? date : null;
}
