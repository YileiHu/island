import type { ComponentProps } from "react";
import Sidebar from "./Sidebar";
import Collapse from "./Collapse";
import { useSidebarCollapsed } from "../lib/sidebarState";

export default function CollapsibleSidebar(props: ComponentProps<typeof Sidebar>) {
  const collapsed = useSidebarCollapsed();
  return (
    <Collapse
      open={!collapsed}
      axis="cols"
      className="h-full flex-shrink-0"
      innerClassName="overflow-hidden h-full flex"
    >
      <Sidebar {...props} />
    </Collapse>
  );
}
