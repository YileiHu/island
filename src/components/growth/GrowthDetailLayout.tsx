import { useState, type ReactNode, type Ref } from "react";
import { ArrowUpRight, Plus } from "lucide-react";
import type { PaletteColor } from "../../lib/colors";
import { useT } from "../../i18n";
import Button from "../Button";
import SectionCard from "../SectionCard";
import GrowthGradeMark from "./GrowthGradeMark";
import LaurelBranch from "./LaurelBranch";
import { useElementSize } from "../useElementSize";
import ChronicleRule from "./ChronicleRule";
import { seasonTitleStyle } from "./displayTitle";
import GrowthDisplayTitle from "./GrowthDisplayTitle";

/** The page owns scrolling. Both columns grow with their contents. */
export default function GrowthDetailLayout({ heading, children, aside }: {
  heading: ReactNode;
  children: ReactNode;
  aside: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-7">
      {heading}
      <GrowthColumns aside={aside}>{children}</GrowthColumns>
    </div>
  );
}

export function GrowthColumns({ children, aside, season = false }: {
  children: ReactNode;
  aside: ReactNode;
  season?: boolean;
}) {
  const [ref, { width }] = useElementSize<HTMLDivElement>();
  return (
    <div ref={ref} className="min-w-0">
      <div className={aside && width >= 840
        ? season
          ? "grid grid-cols-[minmax(0,1fr)_clamp(320px,38%,540px)] items-start gap-8"
          : "grid grid-cols-[minmax(0,1fr)_clamp(300px,32%,400px)] items-start gap-8"
        : "space-y-6"}>
        <div className={season ? "min-w-0 space-y-8" : "min-w-0 space-y-6"}>{children}</div>
        {aside && <aside className="min-w-0 space-y-5">{aside}</aside>}
      </div>
    </div>
  );
}

export function GrowthTimelineLabel({ children }: { children: ReactNode }) {
  return (
    <span className="flex min-w-0 max-w-40 flex-1 items-center gap-2 text-body font-semibold tabular-nums text-secondary" style={seasonTitleStyle}>
      {children}
      <ChronicleRule mirror />
    </span>
  );
}

export function GrowthTimelineNode({ index, count, dotColor, children }: {
  index: number; count: number; dotColor?: string; children: ReactNode;
}) {
  return (
    <div className="relative pb-2 pl-3">
      {index > 0 && <span aria-hidden className="absolute left-0 top-0 h-4 w-px bg-strong/70" />}
      {index < count - 1 && <span aria-hidden className="absolute bottom-0 left-0 top-4 w-px bg-strong/70" />}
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
      <dd className="flex min-h-6 items-center justify-center gap-1.5 break-words text-control tabular-nums text-secondary">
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
  add?: { label: string; onClick: () => void };
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <SectionCard
      title={<span className="text-primary">{title}</span>}
      count={count}
      tintColor={{ ...palette, tint: "transparent" }}
      collapsed={collapsed}
      onToggle={() => setCollapsed(value => !value)}
      bodyClassName="max-h-72 overflow-y-auto p-2"
      headerActions={add && (
        <Button
          variant="ghost"
          size="icon-xs"
          title={add.label}
          aria-label={add.label}
          onClick={event => { event.stopPropagation(); add.onClick(); }}
        >
          <Plus size={14} />
        </Button>
      )}
    >
      {children}
    </SectionCard>
  );
}

export function GrowthDetailHeading({ level, gradeRef, gradePalette, label, title, badge, details, children }: {
  level: number;
  gradeRef?: Ref<HTMLSpanElement>;
  gradePalette: PaletteColor;
  label: string;
  title: string;
  badge: ReactNode;
  details: ReactNode;
  children?: ReactNode;
}) {
  const [headerRef, { width: headerWidth }] = useElementSize<HTMLElement>();
  const stacked = headerWidth > 0 && headerWidth < 520;
  const wide = headerWidth >= 840;
  return (
    <div>
      <header
        ref={headerRef}
        className={`flex min-w-0 flex-wrap items-center gap-y-4 py-3 ${stacked ? "flex-col text-center" : "gap-x-8"}`}
      >
        <div
          className="flex w-52 max-w-full shrink-0 flex-col items-center gap-1"
          style={{
            color: gradePalette.name,
            backgroundImage: `radial-gradient(ellipse closest-side at 50% 42%, ${gradePalette.bg}, transparent)`,
          }}
        >
          <span ref={gradeRef} className="inline-flex max-w-full items-center justify-center gap-1">
            <LaurelBranch />
            <GrowthGradeMark level={level} variant="hero" />
            <LaurelBranch mirror />
          </span>
          <span
            className="flex w-full items-center gap-3 text-body font-semibold tracking-widest"
            style={seasonTitleStyle}
          >
            <ChronicleRule />
            {label}
            <ChronicleRule mirror />
          </span>
        </div>
        <div className={`flex min-w-0 max-w-full flex-col gap-2.5 ${stacked ? "items-center" : "flex-1 items-start"}`}>
          <div className={`flex max-w-full flex-wrap items-center gap-2 ${stacked ? "justify-center" : ""}`}>
            {badge}
          </div>
          <GrowthDisplayTitle
            as="h2"
            tier="l"
            glowColor={gradePalette.tint}
            className="max-w-full break-words text-primary"
            title={title}
          >
            {title}
          </GrowthDisplayTitle>
          {children}
        </div>
        <div className={wide ? "w-[38%] max-w-[480px] space-y-3" : "w-full space-y-3"}>
          {details}
        </div>
      </header>
      <div aria-hidden className="mt-2 flex items-center gap-1" style={{ color: gradePalette.name }}>
        <ChronicleRule />
        <ChronicleRule mirror />
      </div>
    </div>
  );
}
