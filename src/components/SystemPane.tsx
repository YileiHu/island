import { useMemo, type ReactNode } from "react";
import { ToolbarSplitButton } from "./ToolbarControls";
import { useWorkspace } from "../lib/workspace/WorkspaceProvider";
import type { PaneProps, SystemTab } from "../lib/workspace/types";
import ChangelogView from "./ChangelogView";
import Settings from "./Settings";

export interface SystemPageProps {
  active: boolean;
  toolbarScope: string;
  trailing: ReactNode;
}

export default function SystemPane({ tab, focused, visible, onFocus, toolbarScope, splitOpen }: PaneProps<SystemTab>) {
  const { state, closeSplit, openInSplit } = useWorkspace();
  const canSplit = state.tabs.length > 1;
  const trailing = useMemo(() => (
    <ToolbarSplitButton active={splitOpen} disabled={!canSplit}
      onClick={() => splitOpen ? closeSplit() : openInSplit(tab.id)} />
  ), [canSplit, splitOpen, closeSplit, openInSplit, tab.id]);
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
