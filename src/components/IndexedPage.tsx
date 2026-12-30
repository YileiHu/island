import type { ReactNode, Ref } from "react";
import { revealSidebarRow } from "../lib/sidebarState";
import { SidebarNavigation } from "./Sidebar";
import desk from "./Desk.module.css";
import styles from "./IndexedPage.module.css";

interface Props {
  ref?: Ref<HTMLDivElement>;
  scrollRef?: Ref<HTMLDivElement>;
  navLabel: string;
  navigation?: ReactNode;
  children: ReactNode;
  overlay?: ReactNode;
  className?: string;
  pageClassName?: string;
}

// Show the current row when a wider pane restores a previously hidden index.
function revealCurrent(nav: HTMLElement | null) {
  const scroller = nav?.querySelector<HTMLElement>("[data-sidebar-navigation]");
  const row = scroller?.querySelector<HTMLElement>('[aria-current="page"]');
  if (scroller && row) revealSidebarRow(row, scroller);
}

/** One scroll surface for the paper and its sticky index. The caller owns
 * the narrow navigation (toolbar selector or inline source tabs). */
export default function IndexedPage({
  ref, scrollRef, navLabel, navigation, children, overlay,
  className = "h-full w-full", pageClassName = "",
}: Props) {
  return (
    <div ref={ref} className={`${desk.materials} ${desk.desk} relative min-w-0 overflow-hidden [container-type:size] ${className}`}>
      <div ref={scrollRef} className="relative isolate h-full overflow-y-auto [scrollbar-gutter:stable]">
        <div className={`${styles.spread} mx-auto flex w-full ${pageClassName}`}>
          {navigation && (
            <nav ref={revealCurrent} aria-label={navLabel} className={`${desk.stock} ${styles.index}`}>
              <SidebarNavigation className="grid max-h-[inherit] gap-3 overflow-y-auto px-2 py-3">
                {navigation}
              </SidebarNavigation>
            </nav>
          )}
          <div className={`${desk.stock} ${styles.sheet} relative min-w-0 flex-1`}>
            {children}
          </div>
        </div>
      </div>
      {overlay}
    </div>
  );
}
