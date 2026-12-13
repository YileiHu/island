import type { ComponentProps } from "react";
import Sidebar from "./Sidebar";
import { useSidebarCollapsed } from "../lib/sidebarState";

export default function CollapsibleSidebar(props: ComponentProps<typeof Sidebar>) {
  const collapsed = useSidebarCollapsed();
  return (
    <div
      inert={collapsed}
      className={`h-full flex-shrink-0 grid transition-[grid-template-columns] duration-200 ease-out motion-reduce:transition-none ${
        collapsed ? "grid-cols-[0fr]" : "grid-cols-[1fr]"
      }`}
    >
      <div className="overflow-hidden min-w-0 h-full flex">
        <Sidebar {...props} />
      </div>
    </div>
  );
}
