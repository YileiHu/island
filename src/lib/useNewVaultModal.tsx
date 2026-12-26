import { useState, type ReactNode } from "react";
import { FolderPlus } from "lucide-react";
import type { VaultEntry } from "../types";
import { useT } from "../i18n";
import { useToast } from "./toast";
import { normalizePath } from "./paths";
import { persistVaultEntries } from "./vaults";
import PromptModal from "../components/PromptModal";

/**
 * Shared single-input "new note library" prompt for Settings and the library
 * sidebar. The main process creates the folder under Notes (or adopts an
 * existing valid folder of that name), then we append it to the latest
 * vault_paths rather than a possibly stale local list.
 */
export function useNewVaultModal(): { openNewVault: () => void; newVaultModal: ReactNode } {
  const { t } = useT();
  const toast = useToast();
  const [open, setOpen] = useState(false);

  const submit = async (rawName: string) => {
    const name = rawName.trim();
    if (!name) return false;
    try {
      const path = await window.desktop.createManagedVault(name);
      const raw = await window.desktop.getSetting("vault_paths");
      const parsed: VaultEntry[] = raw ? JSON.parse(raw) : [];
      const entries = Array.isArray(parsed) ? parsed : [];
      if (entries.some(entry => normalizePath(entry.path) === normalizePath(path))) {
        toast(t["settings.vaultNameDuplicate"], "error");
        return false;
      }
      await persistVaultEntries([...entries, { name, path }]);
      return true;
    } catch (error) {
      toast(String(error).includes("LIBRARY_EXISTS") ? t["settings.vaultNameDuplicate"] : t["root.libraryError"], "error");
      return false;
    }
  };

  return {
    openNewVault: () => setOpen(true),
    newVaultModal: (
      <PromptModal
        open={open}
        title={t["storage.new"]}
        icon={FolderPlus}
        placeholder={t["settings.vaultNamePlaceholder"]}
        submitLabel={t["storage.new"]}
        onClose={() => setOpen(false)}
        onSubmit={submit}
      />
    ),
  };
}
