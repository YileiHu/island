import { useState, type ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import SectionAddButton, { type SectionAddAction } from "../SectionAddButton";
import type { PaletteColor } from "../../lib/colors";
import { useT } from "../../i18n";
import Button from "../Button";
import SectionCard from "../SectionCard";
import GrowthGradeMark from "./GrowthGradeMark";
import DiamondRule from "../DiamondRule";
import { seasonTitleStyle } from "../../lib/displayTitle";
import desk from "../Desk.module.css";
import styles from "./GrowthDetailLayout.module.css";

/** The page owns scrolling. Both columns grow with their contents. */
export default function GrowthDetailLayout({ heading, children, aside }: {
  heading?: ReactNode;
  children: ReactNode;
  aside: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-7 [container-type:inline-size]">
      {heading}
      <div className={styles.columns}>
        <div className="min-w-0">{children}</div>
        <aside className="min-w-0 space-y-5">{aside}</aside>
      </div>
    </div>
  );
}

export function GrowthTimelineLabel({ children }: { children: ReactNode }) {
  return (
    <span className="flex min-w-0 max-w-40 flex-1 items-center gap-2 text-body font-semibold tabular-nums text-secondary" style={seasonTitleStyle}>
      {children}
      <DiamondRule mirror />
    </span>
  );
}

export function GrowthTimelineNode({ index, count, dotColor, children }: {
  index: number; count: number; dotColor?: string; children: ReactNode;
}) {
  return (
    <div className="relative pb-2 pl-3">
      {index > 0 && <span aria-hidden className="absolute left-0 top-0 h-4 w-px bg-[var(--stroke-default)]" />}
      {index < count - 1 && <span aria-hidden className="absolute bottom-0 left-0 top-4 w-px bg-[var(--stroke-default)]" />}
      <span aria-hidden className={`absolute -left-[3px] top-[13px] size-[7px] bg-[var(--accent)] ${dotColor ? "rotate-45" : "rounded-full"}`} style={{ backgroundColor: dotColor }} />
      {children}
    </div>
  );
}

export function GrowthDetailFacts({ children }: { children: ReactNode }) {
  return (
    <dl className="mx-auto flex max-w-[800px] flex-wrap justify-center gap-x-6 gap-y-3 text-center empty:hidden">
      {children}
    </dl>
  );
}

export function DetailFact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 max-w-full">
      <dt className="field-label">{label}</dt>
      <dd className="flex min-h-6 items-center justify-center gap-1.5 text-control tabular-nums text-secondary [overflow-wrap:anywhere]">
        {children}
      </dd>
    </div>
  );
}

export function LinkedCapabilityFact({ item, level, onOpen }: {
  item: { capabilityId: number | null; capabilityName: string | null };
  level?: number;
  onOpen: (id: number) => void;
}) {
  const { t } = useT();
  const { capabilityId, capabilityName } = item;
  if (!capabilityName) return null;
  return (
    <DetailFact label={t["growth.challengeCapability"]}>
      {level != null && <GrowthGradeMark level={level} variant="chip" title={t["growth.level"]} />}
      <span className="min-w-0">{capabilityName}</span>
      {capabilityId !== null && (
        <Button variant="ghost" size="icon-xs" title={t["growth.openCapability"]}
          aria-label={t["growth.openCapability"]} onClick={() => onOpen(capabilityId)}>
          <ArrowUpRight size={14} />
        </Button>
      )}
    </DetailFact>
  );
}

export function RelatedCard({ title, count, palette, add, children }: {
  title: string;
  count: number | string;
  palette: PaletteColor;
  add?: SectionAddAction;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <SectionCard
      className={`${desk.stock} ${styles.slip}`}
      title={title}
      count={count}
      tintColor={{ ...palette, tint: "transparent" }}
      collapsed={collapsed}
      onToggle={() => setCollapsed(value => !value)}
      bodyClassName="max-h-72 overflow-y-auto p-2"
      headerActions={add && <SectionAddButton {...add} />}
    >
      {children}
    </SectionCard>
  );
}
