import { useMemo, type ReactNode } from "react";
import { Columns3 } from "lucide-react";
import { useT } from "../i18n";
import { useWorkspace } from "../lib/workspace/WorkspaceProvider";
import type { PaneProps, SystemTab } from "../lib/workspace/types";
import Button from "./Button";
import ChangelogView from "./ChangelogView";
import Settings from "./Settings";

export interface SystemPageProps {
  active: boolean;
  toolbarScope: string;
  trailing: ReactNode;
}

export default function SystemPane({ tab, focused, visible, onFocus, toolbarScope, splitOpen }: PaneProps<SystemTab>) {
  const { t } = useT();
  const { state, closeSplit, openInSplit } = useWorkspace();
  const splitLabel = t[splitOpen ? "workspace.closeSplit" : "workspace.openSplit"];
  const canSplit = state.tabs.length > 1;
  const trailing = useMemo(() => (
    <Button variant="ghost" size="icon-sm" title={splitLabel} aria-label={splitLabel}
      active={splitOpen} disabled={!canSplit}
      onClick={() => splitOpen ? closeSplit() : openInSplit(tab.id)}>
      <Columns3 size={16} />
    </Button>
  ), [canSplit, splitLabel, splitOpen, closeSplit, openInSplit, tab.id]);
  const props = { active: focused, toolbarScope, trailing };
  return (
    <div className="h-full min-w-0" onPointerDownCapture={event => {
      if (visible && !focused && event.currentTarget.contains(event.target as Node)) onFocus();
    }}>
      {tab.page === "settings"
        ? <Settings {...props} target={tab.settingsTarget} />
        : <ChangelogView {...props} />}
    </div>
  );
}
