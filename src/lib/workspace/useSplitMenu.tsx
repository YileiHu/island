import { useCallback } from "react";
import { canSplitTab, useObjectActions } from "../useObjectActions";
import { useVaultLock } from "../vaultLock";
import { fileTarget } from "../objects";
import { Columns3 } from "lucide-react";
import type { MenuItem } from "../../components/ContextMenu";
import { useT } from "../../i18n";
import { useWorkspace } from "./WorkspaceProvider";
import type { FileTab } from "./types";

export function useSplitMenu() {
  const { t } = useT();
  const { openDoc, openDocumentIds } = useWorkspace();
  const actions = useObjectActions();
  const lock = useVaultLock();
  return useCallback((tab: FileTab): MenuItem[] => {
    const canSplit = canSplitTab(openDocumentIds, tab.id);
    const restricted = (tab.kind === "note" && tab.origin === "diary")
      || (tab.kind !== "pdf" && actions.isPrivateRoot(tab.vaultPath));
    if (!restricted) return actions.menu(fileTarget(tab), undefined, canSplit);
    if (!canSplit || lock.isLocked(tab.vaultPath)) return [];
    return [{
      label: t["workspace.openSplit"],
      icon: <Columns3 size={14} />,
      onClick: () => openDoc(tab, "other"),
    }];
  }, [openDoc, openDocumentIds, t, actions, lock]);
}
