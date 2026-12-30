import { useCallback, useLayoutEffect, useState, type ComponentProps } from "react";
import Sidebar from "./Sidebar";
import Collapse from "./Collapse";
import styles from "./Sidebar.module.css";
import { useSidebarCollapsed } from "../lib/sidebarState";

export default function CollapsibleSidebar(props: ComponentProps<typeof Sidebar>) {
  const collapsed = useSidebarCollapsed();
  // A reversed grid transition may finish before the normal base duration.
  const [opened, setOpened] = useState(!collapsed);
  const finishOpening = useCallback(() => setOpened(true), []);
  useLayoutEffect(() => {
    if (collapsed) setOpened(false);
  }, [collapsed]);
  return (
    <Collapse
      open={!collapsed}
      axis="cols"
      onEntered={opened ? undefined : finishOpening}
      className={`h-full flex-shrink-0 !ease-in-out ${collapsed || !opened ? styles.rail : ""}`}
      innerClassName="overflow-clip h-full flex justify-end"
    >
      <Sidebar {...props} />
    </Collapse>
  );
}
