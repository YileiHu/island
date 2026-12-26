import { useState } from "react";
import { Shapes } from "lucide-react";
import CollectionIconPicker from "../components/CollectionIconPicker";
import type { MenuItem } from "../components/ContextMenu";
import { useT } from "../i18n";
import type { VaultEntry } from "../types";
import { DEFAULT_VAULT_ICON, findCollectionIcon } from "./collectionIcons";
import { normalizePath } from "./paths";
import { useToast } from "./toast";
import { persistVaultEntries } from "./vaults";

export function useIconPicker() {
  const { t } = useT();
  const [target, setTarget] = useState<{ value?: string; pick: (id: string) => void } | null>(null);
  const open = (value: string | undefined, pick: (id: string) => void) => setTarget({ value, pick });
  const menuItem = (value: string | undefined, pick: (id: string) => void): MenuItem => ({
    label: t["menu.changeIcon"],
    icon: <Shapes size={14} />,
    onClick: () => open(value, pick),
  });
  const picker = (
    <CollectionIconPicker
      open={target !== null}
      value={target?.value}
      onPick={(id) => {
        target?.pick(id);
        setTarget(null);
      }}
      onClose={() => setTarget(null)}
    />
  );
  return { open, menuItem, picker };
}

export function useVaultIconPicker() {
  const { t } = useT();
  const showToast = useToast();
  const { open, menuItem, picker } = useIconPicker();
  const iconFor = (vault: VaultEntry) => findCollectionIcon(vault.icon, DEFAULT_VAULT_ICON).id;
  const itemFor = (vault: VaultEntry) => menuItem(iconFor(vault), async (icon) => {
    try {
      // Read the registry at commit time to preserve edits made while the picker was open.
      const raw = await window.desktop.getSetting("vault_paths");
      const entries: VaultEntry[] = JSON.parse(raw ?? "[]");
      const entry = entries.find((item) => normalizePath(item.path) === normalizePath(vault.path));
      if (!entry || iconFor(entry) === icon) return;
      if (icon === DEFAULT_VAULT_ICON) delete entry.icon;
      else entry.icon = icon;
      await persistVaultEntries(entries);
    } catch {
      showToast(t["common.saveFailed"], "error");
    }
  });
  return { iconFor, itemFor, picker, openPicker: open };
}
