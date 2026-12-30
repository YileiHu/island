import { useMemo, type ReactNode } from "react";
import { ToolbarSplitButton } from "./ToolbarControls";
import { useCompactPane } from "../lib/useCompactPane";
import { useWorkspace } from "../lib/workspace/WorkspaceProvider";
import type { PaneProps, SystemTab } from "../lib/workspace/types";
import ChangelogView from "./ChangelogView";
import Settings from "./Settings";

export interface SystemPageProps {
  toolbarScope: string;
  trailing: ReactNode;
  compact: boolean;
  visible: boolean;
}

export default function SystemPane({ tab, focused, visible, onFocus, toolbarScope, splitOpen }: PaneProps<SystemTab>) {
  const { state, closeSplit, openInSplit } = useWorkspace();
  const [measurePane, compact] = useCompactPane();
  const canSplit = state.tabs.length > 1;
  const trailing = useMemo(() => (
    <ToolbarSplitButton active={splitOpen} disabled={!canSplit}
      onClick={() => splitOpen ? closeSplit() : openInSplit(tab.id)} />
  ), [canSplit, splitOpen, closeSplit, openInSplit, tab.id]);
  const props = { toolbarScope, trailing, compact, visible };
  return (
    <div ref={measurePane} className="h-full min-w-0" onPointerDownCapture={event => {
      if (visible && !focused && event.currentTarget.contains(event.target as Node)) onFocus();
    }}>
      {tab.page === "settings"
        ? <Settings {...props} target={tab.settingsTarget} />
        : <ChangelogView {...props} />}
    </div>
  );
}
