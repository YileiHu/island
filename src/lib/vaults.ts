import { refreshLayout } from "./api";
import { useEffect, useState } from "react";
import type { VaultEntry } from "../types";

// Settings sections unmount when another category is selected, so a hook-local
// `loaded` flag would flash the skeleton again on every revisit. The always
// mounted VaultLockProvider keeps this session-scoped cache warm instead.
let cache: VaultEntry[] | null = null;

/** Last read of the vault list, or null before the first successful read. */
export function readVaultEntriesCache(): VaultEntry[] | null {
  return cache;
}

export function writeVaultEntriesCache(vaults: VaultEntry[]): void {
  cache = vaults;
}

export async function persistVaultEntries(entries: VaultEntry[]): Promise<void> {
  await window.desktop.setSetting("vault_paths", JSON.stringify(entries));
  await refreshLayout();
  writeVaultEntriesCache(entries);
  window.dispatchEvent(new CustomEvent("vaults-changed"));
}

/**
 * Registered vaults, re-read whenever another surface adds, renames or
 * removes one. Shared by the vault settings page and the diary setup so both
 * show the same list without each keeping its own copy in sync.
 */
export function useVaultEntries(): { vaults: VaultEntry[]; loaded: boolean } {
  const [vaults, setVaults] = useState<VaultEntry[]>(() => readVaultEntriesCache() ?? []);
  const [loaded, setLoaded] = useState(() => readVaultEntriesCache() !== null);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void (async () => {
        let next: VaultEntry[] = [];
        try {
          const raw = await window.desktop.getSetting("vault_paths");
          const parsed = raw ? JSON.parse(raw) as VaultEntry[] : [];
          next = Array.isArray(parsed) ? parsed : [];
        } catch {
          // A malformed setting reads as "none"; the next event retries.
        }
        if (cancelled) return;
        writeVaultEntriesCache(next);
        setVaults(next);
        setLoaded(true);
      })();
    };
    load();
    window.addEventListener("vaults-changed", load);
    return () => {
      cancelled = true;
      window.removeEventListener("vaults-changed", load);
    };
  }, []);

  return { vaults, loaded };
}
