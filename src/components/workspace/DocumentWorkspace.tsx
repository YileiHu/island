import { draggedObject } from "../../lib/objectLinks";
import { objectRegistry } from "../../lib/objects";
import { useObjectActions } from "../../lib/useObjectActions";
import { Fragment, useEffect, useMemo, useRef } from "react";
import { SPLIT_MIN_RATIO, SPLIT_DEFAULT_RATIO } from "../../lib/workspace/navigation";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import type { PaneProps, PaneSide, WorkspaceTab } from "../../lib/workspace/types";
import { tabBehavior } from "../../lib/workspace/tabRegistry";
import { TabSessionContext } from "../../lib/workspace/sessions";
import { useT } from "../../i18n";
import ResizeHandle from "../ResizeHandle";
// Keep file-specific hooks inside DocumentPane. Non-file tabs can supply
// their own pane without mounting the file library / diary subscriptions.
export type PaneRegistry = {
  [K in WorkspaceTab["kind"]]: React.ComponentType<PaneProps<Extract<WorkspaceTab, { kind: K }>>>;
};

interface Props {
  tabPanes: PaneRegistry;
  active: boolean;
}

interface PaneLayout {
  side: PaneSide | null;
  id: string;
}

export default function DocumentWorkspace({ active, tabPanes }: Props) {
  const { t } = useT();
  const actions = useObjectActions();
  const { state, setSplitRatio, focusSide, activateDoc, setLibrary, sessions, dirtyIds } = useWorkspace();
  const lastLayoutRef = useRef<PaneLayout[] | null>(null);
  const syncedTabRef = useRef<string | null>(null);
  const leftPaneRef = useRef<HTMLDivElement>(null);
  const { splitRatio } = state;

  const currentLayout = useMemo<PaneLayout[] | null>(() => {
    if (state.split) {
      return [
        { side: "left", id: state.split.leftId },
        { side: "right", id: state.split.rightId },
      ];
    }
    return state.activeId ? [{ side: null, id: state.activeId }] : null;
  }, [state.activeId, state.split]);

  useEffect(() => {
    if (currentLayout) lastLayoutRef.current = currentLayout;
  }, [currentLayout]);

  // Focusing a document selects the library it belongs to; manually choosing
  // another library in the sidebar then sticks until the focus changes.
  const activeTab = useMemo(
    () => state.tabs.find((tab) => tab.id === state.activeId) ?? null,
    [state.activeId, state.tabs],
  );
  // Restoring the workspace must not overwrite the persisted library choice.
  const activeIdRef = useRef(state.activeId);
  activeIdRef.current = state.activeId;
  useEffect(() => {
    if (state.hydrated) syncedTabRef.current = activeIdRef.current;
  }, [state.hydrated]);
  const owner = useMemo(() => activeTab && tabBehavior(activeTab).describe(state.diaryVaultPath),
    [activeTab, state.diaryVaultPath]);

  useEffect(() => {
    if (!activeTab) {
      // Returning to the same tab after visiting another vault is a new focus.
      syncedTabRef.current = null;
      return;
    }
    if (syncedTabRef.current === activeTab.id) return;
    syncedTabRef.current = activeTab.id;
    if (owner?.module === "library") setLibrary(owner.library);
  }, [activeTab, setLibrary, owner]);

  // Module pages hide the workspace without unmounting it, so readers keep
  // their page/zoom while the user browses the library.
  const layout = currentLayout ?? lastLayoutRef.current;
  // Park pending writers and explicitly retained panes. System pages keep
  // their form state, sidebar selection and scroll until the tab closes.
  const panes = [...(layout ?? [])];
  for (const tab of state.tabs) {
    if (panes.some(pane => pane.id === tab.id)) continue;
    if (dirtyIds.has(tab.id) || tabBehavior(tab).keepMounted) panes.push({ side: null, id: tab.id });
  }

  return (
    <div
      className={active ? "h-full relative" : "absolute inset-0 invisible"}
      aria-hidden={!active}
    >
      {panes.length > 0 && (
        <div className="h-full flex">
          <div className="flex-1 min-w-0 h-full flex">
            {panes.map((pane, index) => {
              const tab = state.tabs.find((entry) => entry.id === pane.id);
              if (!tab) return null;
              // The mapped registry checks each component against its own kind.
              const Pane = tabPanes[tab.kind] as React.ComponentType<PaneProps<WorkspaceTab>>;
              const split = state.split !== null;
              const parked = index >= (layout?.length ?? 0);
              const showSplit = !parked && split;
              const focused = state.split
                ? state.split.focused === pane.side
                : true;
              const toolbarScope = parked ? `parked:${tab.id}` : state.split ? `doc:${pane.side}` : "doc:single";
              return (
                <Fragment key={tab.id}>
                  {index > 0 && showSplit && (
                    <ResizeHandle
                      unit="%"
                      label={t["workspace.resizeSplit"]}
                      value={splitRatio * 100}
                      min={SPLIT_MIN_RATIO * 100}
                      max={(1 - SPLIT_MIN_RATIO) * 100}
                      step={5}
                      initial={SPLIT_DEFAULT_RATIO * 100}
                      onPreview={(percent) => {
                        // Keep expensive editors and PDF canvases out of the drag render loop.
                        if (leftPaneRef.current) leftPaneRef.current.style.width = `${percent}%`;
                      }}
                      onChange={(percent) => setSplitRatio(percent / 100)}
                    />
                  )}
                  <div
                    key="content"
                    hidden={parked}
                    onDragOver={event => {
                      const target = draggedObject(event.dataTransfer);
                      if (!event.defaultPrevented && target && objectRegistry[target.ref.kind].split) {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "copy";
                      }
                    }}
                    onDrop={event => {
                      if (event.defaultPrevented) return;
                      const target = draggedObject(event.dataTransfer, true);
                      if (!target || !objectRegistry[target.ref.kind].split) return;
                      event.preventDefault();
                      void actions.openTarget(target, !split || !focused);
                    }}
                    ref={index === 0 ? leftPaneRef : undefined}
                    style={showSplit && index === 0 ? { width: `${splitRatio * 100}%` } : undefined}
                    onFocusCapture={(event) => {
                      if (active && split && !focused && pane.side && event.currentTarget.contains(event.target)) {
                        focusSide(pane.side);
                      }
                    }}
                    className={`relative min-w-0 h-full ${active && !parked ? "motion-pane" : ""} ${showSplit && index === 0 ? "flex-shrink-0" : "flex-1"} ${
                      parked ? "hidden" : showSplit && focused ? "after:absolute after:inset-x-0 after:top-0 after:z-10 after:h-0.5 after:bg-accent after:pointer-events-none" : ""
                    }`}
                  >
                    <TabSessionContext.Provider value={sessions.get(tab.id)!}>
                      <Pane
                        tab={tab}
                        parked={parked}
                        focused={active && !parked && focused}
                        visible={active && !parked}
                        toolbarScope={toolbarScope}
                        splitOpen={state.split !== null}
                        onFocus={() => {
                          if (state.split && pane.side) focusSide(pane.side);
                          else activateDoc(tab.id);
                        }}
                      />
                    </TabSessionContext.Provider>
                  </div>
                </Fragment>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
