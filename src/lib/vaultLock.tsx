import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { VaultPrivacyStatus } from "../shared/models";
import { bumpAssetEpoch } from "../components/editor/assetUrl";
import { clearVaultEmbedCache } from "../components/embeds/loader";
import UnlockVaultModal from "../components/vault/UnlockVaultModal";
import { normalizePath } from "./workspace/types";
import { managedDiaryRoot } from "./api";
import { clearDiaryArchiveCache } from "./diaryCache";

const ACTIVITY_THROTTLE_MS = 5000;

interface UnlockTarget {
  path: string;
  onUnlocked?: () => void;
}

interface UnlockOptions {
  onUnlocked?: () => void;
  formClassName?: string;
}

interface VaultLockContextValue {
  // Bumped on every lock/unlock/privacy change so consumers can reload.
  epoch: number;
  isLocked: (vaultPath: string) => boolean;
  lock: (vaultPath: string) => Promise<void>;
  requestUnlock: (vaultPath: string, request?: (() => void) | UnlockOptions, displayName?: string) => void;
  refresh: () => Promise<void>;
}

const VaultLockContext = createContext<VaultLockContextValue | null>(null);

export function VaultLockProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<VaultPrivacyStatus | null>(null);
  const [epoch, setEpoch] = useState(0);
  const [unlockTarget, setUnlockTarget] = useState<UnlockTarget | null>(null);
  // Keep the caller's styling through the exit transition, without retaining
  // its callback. Every subsequent request sets its own class or clears it.
  const [unlockFormClass, setUnlockFormClass] = useState<string>();

  const revision = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++revision.current;
    try {
      const next = await window.desktop.getDiaryVaultState();
      if (revision.current === request) setStatus(next);
    } catch {
      // Fail closed until the next focus or successful unlock.
      if (revision.current === request) setStatus(null);
    }
  }, []);

  const patchStatus = useCallback((path: string, patch: Pick<VaultPrivacyStatus, "locked">) => {
    revision.current++;
    setStatus({ path, private: true, ...patch });
  }, []);

  useEffect(() => {
    void refresh();
    const onRefresh = () => { void refresh(); };
    window.addEventListener("focus", onRefresh);
    return () => {
      window.removeEventListener("focus", onRefresh);
    };
  }, [refresh]);

  useEffect(() => {
    const handleLocked = () => {
      const vaultPath = managedDiaryRoot;
      if (!vaultPath) return;
      patchStatus(vaultPath, { locked: true });
      clearVaultEmbedCache(vaultPath);
      // Diary summaries hold previews; never leave them in renderer memory
      // after the diary locks.
      clearDiaryArchiveCache(vaultPath);
      bumpAssetEpoch();
      setEpoch((value) => value + 1);
      window.dispatchEvent(new CustomEvent("vault:locked", { detail: { path: vaultPath } }));
    };
    const handleUnlocked = () => {
      const vaultPath = managedDiaryRoot;
      if (!vaultPath) return;
      patchStatus(vaultPath, { locked: false });
      bumpAssetEpoch();
      setEpoch((value) => value + 1);
      window.dispatchEvent(new CustomEvent("vault:unlocked", { detail: { path: vaultPath } }));
    };
    const unsubLocked = window.desktop.onVaultLocked(handleLocked);
    const unsubUnlocked = window.desktop.onVaultUnlocked(handleUnlocked);
    const unsubPrivacy = window.desktop.onVaultPrivacyChanged((status) => {
      revision.current++;
      setStatus(status);
      clearVaultEmbedCache(status.path);
      bumpAssetEpoch();
      setEpoch((value) => value + 1);
      if (status.private && status.locked) {
        clearDiaryArchiveCache(status.path);
        window.dispatchEvent(new CustomEvent("vault:locked", { detail: { path: status.path } }));
      }
    });
    return () => {
      unsubLocked();
      unsubUnlocked();
      unsubPrivacy();
    };
  }, [patchStatus]);

  useEffect(() => {
    if (!status?.private || status.locked) return;
    let last = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - last < ACTIVITY_THROTTLE_MS) return;
      last = now;
      void window.desktop.touchDiary();
    };
    window.addEventListener("pointerdown", onActivity, true);
    window.addEventListener("keydown", onActivity, true);
    return () => {
      window.removeEventListener("pointerdown", onActivity, true);
      window.removeEventListener("keydown", onActivity, true);
    };
  }, [status]);

  const isLocked = useCallback(
    (vaultPath: string) => Boolean(vaultPath && normalizePath(vaultPath) === normalizePath(managedDiaryRoot)
      && (!status?.private || status.locked)),
    [status],
  );

  const lock = useCallback(async (vaultPath: string) => {
    if (normalizePath(vaultPath)===normalizePath(managedDiaryRoot)) await window.desktop.lockDiary();
  }, []);

  const requestUnlock = useCallback((
    vaultPath: string,
    request?: (() => void) | UnlockOptions,
  ) => {
    if (!managedDiaryRoot || normalizePath(vaultPath)!==normalizePath(managedDiaryRoot)) return;
    const options = typeof request === "function" ? { onUnlocked: request } : request;
    setUnlockFormClass(options?.formClassName);
    setUnlockTarget({ path: managedDiaryRoot, onUnlocked: options?.onUnlocked });
  }, []);

  const handleUnlock = useCallback(async (password: string) => {
    if (!unlockTarget) return;
    await window.desktop.unlockDiary(password);
    // Patch immediately so the caller can select the vault without waiting for
    // the IPC event round-trip.
    patchStatus(unlockTarget.path, { locked: false });
    const onUnlocked = unlockTarget.onUnlocked;
    setUnlockTarget(null);
    onUnlocked?.();
  }, [patchStatus, unlockTarget]);

  const value = useMemo<VaultLockContextValue>(
    () => ({ epoch, isLocked, lock, requestUnlock, refresh }),
    [epoch, isLocked, lock, requestUnlock, refresh],
  );

  return (
    <VaultLockContext.Provider value={value}>
      {children}
      <UnlockVaultModal
        open={unlockTarget !== null}
        formClassName={unlockFormClass}
        onClose={() => setUnlockTarget(null)}
        onUnlock={handleUnlock}
      />
    </VaultLockContext.Provider>
  );
}

export function useVaultLock(): VaultLockContextValue {
  const value = useContext(VaultLockContext);
  if (!value) throw new Error("useVaultLock must be used inside VaultLockProvider");
  return value;
}
