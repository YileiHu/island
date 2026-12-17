import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import CollapsibleSidebar from "./CollapsibleSidebar";
import IslandHorizon from "./IslandHorizon";

const SlotContext = createContext<HTMLElement | null>(null);

export function AppSidebarSlotProvider({ header, children }: { header: ReactNode; children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return (
    <SlotContext.Provider value={slot}>
      <div className="flex-1 min-h-0 flex">
        <CollapsibleSidebar>
          {header}
          <div ref={setSlot} className="flex min-h-0 flex-1" />
        </CollapsibleSidebar>
        <div className="flex-1 min-w-0 flex flex-col">{children}</div>
      </div>
    </SlotContext.Provider>
  );
}

interface ModuleSidebarProps {
  active: boolean;
  fill?: boolean;
  children: ReactNode;
}

// Keep inactive navigation mounted while sharing one full-height shell.
export function ModuleSidebar({ active, fill = false, children }: ModuleSidebarProps) {
  const slot = useContext(SlotContext);
  if (!slot) return null;
  return createPortal(
    <div
      hidden={!active}
      className={`min-h-0 min-w-0 flex-1 px-2 py-3 ${
        !active ? "hidden" : fill ? "flex flex-col overflow-hidden" : "overflow-y-auto"
      }`}
    >
      <div className={fill ? "flex min-h-0 flex-1 flex-col" : "flex min-h-full flex-col"}>
        {children}
        <div aria-hidden className="relative min-h-0 flex-1 overflow-hidden">
          <IslandHorizon className="absolute inset-x-0 bottom-0 max-h-full w-full opacity-40" />
        </div>
      </div>
    </div>,
    slot,
  );
}
