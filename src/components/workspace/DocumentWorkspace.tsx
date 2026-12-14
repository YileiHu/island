import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { clampRatio, SPLIT_MIN_RATIO, SPLIT_DEFAULT_RATIO } from "../../lib/workspace/navigation";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import type { PaneProps, PaneSide, WorkspaceTab } from "../../lib/workspace/types";
import { tabBehavior } from "../../lib/workspace/tabRegistry";
import { TabSessionContext } from "../../lib/workspace/sessions";
import { useT } from "../../i18n";
import { resizeSeparator } from "../../lib/resizeSeparator";
import DocumentSidebar from "./DocumentSidebar";
import { ModuleSidebar } from "../AppSidebarSlot";

// Keep file-specific hooks inside DocumentPane. Non-file tabs can supply
// their own pane without mounting the file library / diary subscriptions.
export type PaneRegistry = {
  [K in WorkspaceTab["kind"]]: React.ComponentType<PaneProps<Extract<WorkspaceTab, { kind: K }>>>;
};

interface Props {
  tabPanes: PaneRegistry;
  active: boolean;
  writingFocus: boolean;
}

interface PaneLayout {
  side: PaneSide | null;
  id: string;
}

export default function DocumentWorkspace({ active, writingFocus, tabPanes }: Props) {
  const { t } = useT();
  const { state, setSplitRatio, focusSide, activateDoc, setLibrary, sessions, dirtyIds } = useWorkspace();
  const lastLayoutRef = useRef<PaneLayout[] | null>(null);
  const syncedTabRef = useRef<string | null>(null);
  const panesRef = useRef<HTMLDivElement>(null);
  const leftPaneRef = useRef<HTMLDivElement>(null);
  const ratioRef = useRef(SPLIT_DEFAULT_RATIO);
  const draggingRef = useRef(false);
  const { splitRatio } = state;
  const [dragging, setDragging] = useState(false);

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
    if (!activeTab || syncedTabRef.current === activeTab.id) return;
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

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    ratioRef.current = splitRatio;
    draggingRef.current = true;
    setDragging(true);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
  };

  // Write the width straight to the DOM while dragging: re-rendering the
  // panes (CodeMirror / the PDF canvas) on every pointer move is far too slow.
  const resize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || !panesRef.current || !leftPaneRef.current) return;
    const rect = panesRef.current.getBoundingClientRect();
    if (rect.width === 0) return;
    const next = clampRatio((event.clientX - rect.left) / rect.width);
    ratioRef.current = next;
    leftPaneRef.current.style.width = `${next * 100}%`;
  };

  const endResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setDragging(false);
    // Commit the final width to state so later renders keep the ratio.
    setSplitRatio(ratioRef.current);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
  };

  return (
    <div
      className={active ? "h-full relative" : "absolute inset-0 invisible"}
      aria-hidden={!active}
    >
      {panes.length > 0 && (
        <div className="h-full flex">
          <ModuleSidebar active={active && owner?.module === "library" && !writingFocus}>
            <DocumentSidebar />
          </ModuleSidebar>
          <div ref={panesRef} className="flex-1 min-w-0 h-full flex">
            {panes.map((pane, index) => {
              const tab = state.tabs.find((entry) => entry.id === pane.id);
              if (!tab) return null;
              // The mapped registry checks each component against its own kind.
              const Pane = tabPanes[tab.kind] as React.ComponentType<PaneProps<WorkspaceTab>>;
              const split = state.split !== null;
              const parked = index >= (layout?.length ?? 0);
              const showSplit = !parked && split && !writingFocus;
              const focused = state.split
                ? state.split.focused === pane.side
                : true;
              const toolbarScope = parked ? `parked:${tab.id}` : state.split ? `doc:${pane.side}` : "doc:single";
              return (
                <Fragment key={tab.id}>
                  {index > 0 && showSplit && (
                    <div
                      {...resizeSeparator({
                        label: t["workspace.resizeSplit"], value: Math.round(splitRatio * 100),
                        min: SPLIT_MIN_RATIO * 100, max: (1 - SPLIT_MIN_RATIO) * 100,
                        step: 5, initial: SPLIT_DEFAULT_RATIO * 100,
                        onChange: (percent) => {
                          ratioRef.current = percent / 100;
                          setSplitRatio(ratioRef.current);
                        },
                      })}
                      onPointerDown={startResize}
                      onPointerMove={resize}
                      onPointerUp={endResize}
                      onPointerCancel={endResize}
                      className={`relative z-10 w-px flex-shrink-0 cursor-col-resize touch-none after:absolute after:inset-y-0 after:-inset-x-1.5 after:transition-colors ${
                        dragging ? "bg-accent after:bg-accent/20" : "bg-strong/60 hover:bg-accent hover:after:bg-accent/10 focus-visible:bg-accent"
                      }`}
                    />
                  )}
                  <div
                    key="content"
                    hidden={parked}
                    ref={index === 0 ? leftPaneRef : undefined}
                    style={showSplit && index === 0 ? { width: `${splitRatio * 100}%` } : undefined}
                    onFocusCapture={(event) => {
                      if (active && split && !focused && pane.side && event.currentTarget.contains(event.target)) {
                        focusSide(pane.side);
                      }
                    }}
                    className={`relative min-w-0 h-full ${showSplit && index === 0 ? "flex-shrink-0" : "flex-1"} ${
                      parked || (writingFocus && !focused) ? "hidden" : showSplit && focused ? "after:absolute after:inset-x-0 after:top-0 after:z-10 after:h-0.5 after:bg-accent after:pointer-events-none" : ""
                    }`}
                  >
                    <TabSessionContext.Provider value={sessions.get(tab.id)!}>
                      <Pane
                        tab={tab}
                        parked={parked}
                        focused={active && !parked && focused}
                        visible={active && !parked && (!writingFocus || focused)}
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
