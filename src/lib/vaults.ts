import { useEffect, useState } from "react";
import type { VaultEntry } from "../types";

/**
 * Registered vaults, re-read whenever another surface adds, renames or
 * removes one. Shared by the vault settings page and the diary setup so both
 * show the same list without each keeping its own copy in sync.
 */
export function useVaultEntries(): { vaults: VaultEntry[]; loaded: boolean } {
  const [vaults, setVaults] = useState<VaultEntry[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void (async () => {
        try {
          const raw = await window.prism.getSetting("vault_paths");
          const parsed = raw ? JSON.parse(raw) as VaultEntry[] : [];
          if (!cancelled) setVaults(Array.isArray(parsed) ? parsed : []);
        } catch {
          if (!cancelled) setVaults([]);
        } finally {
          if (!cancelled) setLoaded(true);
        }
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
