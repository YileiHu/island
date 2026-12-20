import { clearCanvasClipboard } from "./canvas/clipboard";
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
import { pathLeafName } from "./paths";
import { clearDiaryArchiveCache } from "./diaryCache";
import { useVaultEntries } from "./vaults";
import { useSettings } from "./settings";
import { useT } from "../i18n";

const ACTIVITY_THROTTLE_MS = 5000;

interface UnlockTarget {
  path: string;
  name: string;
  onUnlocked?: () => void;
}

interface VaultLockContextValue {
  statuses: VaultPrivacyStatus[];
  // Bumped on every lock/unlock/privacy change so consumers can reload.
  epoch: number;
  isPrivate: (vaultPath: string) => boolean;
  isLocked: (vaultPath: string) => boolean;
  lock: (vaultPath: string) => Promise<void>;
  /**
   * The only password entry point: opens the shared unlock dialog. Callers
   * that already hold the vault entry pass its display name so the prompt
   * never falls back to a folder name.
   */
  requestUnlock: (vaultPath: string, onUnlocked?: () => void, displayName?: string) => void;
  refresh: () => Promise<void>;
}

const VaultLockContext = createContext<VaultLockContextValue | null>(null);

export function VaultLockProvider({ children }: { children: ReactNode }) {
  const { t } = useT();
  const { get: getSetting } = useSettings();
  // The unlock prompt should read like the rest of the UI: the vault's own
  // name, not its folder name. `vault_paths` is the source the sidebar and
  // settings use, and re-reads on rename events.
  const { vaults } = useVaultEntries();
  const [statuses, setStatuses] = useState<VaultPrivacyStatus[]>([]);
  const [epoch, setEpoch] = useState(0);
  const [unlockTarget, setUnlockTarget] = useState<UnlockTarget | null>(null);

  const statusMap = useMemo(
    () => new Map(statuses.map((status) => [normalizePath(status.path), status])),
    [statuses],
  );
  const statusMapRef = useRef(statusMap);
  statusMapRef.current = statusMap;

  const refresh = useCallback(async () => {
    try {
      setStatuses(await window.desktop.getVaultPrivacyStatuses());
    } catch {
      // Main process may be mid-startup; the next focus/vault change retries.
    }
  }, []);

  const patchStatus = useCallback((vaultPath: string, patch: Partial<VaultPrivacyStatus>) => {
    const key = normalizePath(vaultPath);
    setStatuses((prev) => prev.map((status) =>
      normalizePath(status.path) === key ? { ...status, ...patch } : status,
    ));
  }, []);

  useEffect(() => {
    void refresh();
    const onRefresh = () => { void refresh(); };
    window.addEventListener("focus", onRefresh);
    window.addEventListener("vaults-changed", onRefresh);
    return () => {
      window.removeEventListener("focus", onRefresh);
      window.removeEventListener("vaults-changed", onRefresh);
    };
  }, [refresh]);

  useEffect(() => {
    const handleLocked = (vaultPath: string) => {
      patchStatus(vaultPath, { locked: true });
      clearCanvasClipboard(vaultPath);
      clearVaultEmbedCache(vaultPath);
      // Diary summaries hold previews; never leave them in renderer memory
      // after a private vault locks.
      clearDiaryArchiveCache(vaultPath);
      bumpAssetEpoch();
      setEpoch((value) => value + 1);
      window.dispatchEvent(new CustomEvent("vault:locked", { detail: { path: vaultPath } }));
    };
    const handleUnlocked = (vaultPath: string) => {
      patchStatus(vaultPath, { locked: false });
      bumpAssetEpoch();
      setEpoch((value) => value + 1);
      window.dispatchEvent(new CustomEvent("vault:unlocked", { detail: { path: vaultPath } }));
    };
    const unsubLocked = window.desktop.onVaultLocked(handleLocked);
    const unsubUnlocked = window.desktop.onVaultUnlocked(handleUnlocked);
    const unsubPrivacy = window.desktop.onVaultPrivacyChanged((status) => {
      const key = normalizePath(status.path);
      setStatuses((prev) => prev.some((entry) => normalizePath(entry.path) === key)
        ? prev.map((entry) => (normalizePath(entry.path) === key ? status : entry))
        : [...prev, status]);
      clearCanvasClipboard(status.path);
      clearVaultEmbedCache(status.path);
      bumpAssetEpoch();
      setEpoch((value) => value + 1);
      if (status.private && status.locked) {
        clearDiaryArchiveCache(status.path);
        window.dispatchEvent(new CustomEvent("vault:locked", { detail: { path: status.path } }));
      }
      window.dispatchEvent(new CustomEvent("vaults-changed"));
    });
    return () => {
      unsubLocked();
      unsubUnlocked();
      unsubPrivacy();
    };
  }, [patchStatus]);

  // Keep unlocked vaults alive while the pointer/keyboard is in use. Throttled
  // and only active when at least one private vault is actually unlocked.
  useEffect(() => {
    let last = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - last < ACTIVITY_THROTTLE_MS) return;
      last = now;
      const anyUnlocked = Array.from(statusMapRef.current.values())
        .some((status) => status.private && !status.locked);
      if (!anyUnlocked) return;
      void window.desktop.touchVaults();
    };
    window.addEventListener("pointerdown", onActivity, true);
    window.addEventListener("keydown", onActivity, true);
    return () => {
      window.removeEventListener("pointerdown", onActivity, true);
      window.removeEventListener("keydown", onActivity, true);
    };
  }, []);

  const isPrivate = useCallback(
    (vaultPath: string) => Boolean(vaultPath && statusMap.get(normalizePath(vaultPath))?.private),
    [statusMap],
  );

  const isLocked = useCallback(
    (vaultPath: string) => Boolean(vaultPath && statusMap.get(normalizePath(vaultPath))?.locked),
    [statusMap],
  );

  const lock = useCallback(async (vaultPath: string) => {
    await window.desktop.lockVault(vaultPath);
  }, []);

  const requestUnlock = useCallback((
    vaultPath: string,
    onUnlocked?: () => void,
    displayName?: string,
  ) => {
    const diaryPath = getSetting("growth_diary_vault");
    const entry = vaults.find(
      (vault) => normalizePath(vault.path) === normalizePath(vaultPath),
    );
    // The diary root is not a registered vault, so it has no entry to name it;
    // it always reads simply as "日记" in the prompt. Registered vaults use
    // their literal display name, never the folder name, and callers that
    // already hold the entry pass it in directly.
    const name =
      displayName?.trim()
      || (diaryPath && normalizePath(diaryPath) === normalizePath(vaultPath)
        ? t["growth.view.diary"]
        : entry?.name?.trim() || pathLeafName(vaultPath));
    setUnlockTarget({ path: vaultPath, name, onUnlocked });
  }, [getSetting, t, vaults]);

  const handleUnlock = useCallback(async (password: string) => {
    if (!unlockTarget) return;
    await window.desktop.unlockVault(unlockTarget.path, password);
    // Patch immediately so the caller can select the vault without waiting for
    // the IPC event round-trip.
    patchStatus(unlockTarget.path, { locked: false });
    const onUnlocked = unlockTarget.onUnlocked;
    setUnlockTarget(null);
    onUnlocked?.();
  }, [patchStatus, unlockTarget]);

  const value = useMemo<VaultLockContextValue>(
    () => ({ statuses, epoch, isPrivate, isLocked, lock, requestUnlock, refresh }),
    [statuses, epoch, isPrivate, isLocked, lock, requestUnlock, refresh],
  );

  return (
    <VaultLockContext.Provider value={value}>
      {children}
      <UnlockVaultModal
        open={unlockTarget !== null}
        vaultName={unlockTarget?.name ?? ""}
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
