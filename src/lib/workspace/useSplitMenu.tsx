import { useCallback } from "react";
import { Columns3 } from "lucide-react";
import type { MenuItem } from "../../components/ContextMenu";
import { useT } from "../../i18n";
import { useWorkspace } from "./WorkspaceProvider";
import type { WorkspaceTab } from "./types";

export function useSplitMenu() {
  const { t } = useT();
  const { openDoc, openDocumentIds } = useWorkspace();
  return useCallback((tab: WorkspaceTab): MenuItem[] => {
    if (!openDocumentIds.size || (openDocumentIds.size === 1 && openDocumentIds.has(tab.id))) return [];
    return [{
      label: t["workspace.openSplit"],
      icon: <Columns3 size={14} />,
      onClick: () => openDoc(tab, "other"),
    }];
  }, [openDoc, openDocumentIds, t]);
}
