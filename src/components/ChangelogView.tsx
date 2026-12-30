import Collapse from "./Collapse";
import type { SystemPageProps } from "./SystemPane";
import { useCallback, useMemo, useRef, useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import Button from "./Button";
import DisplayTitle from "./DisplayTitle";
import DiamondRule from "./DiamondRule";
import GlowBadge from "./GlowBadge";
import NavItem from "./NavItem";
import SelectButton from "./SelectButton";
import SectionCard from "./SectionCard";
import { SidebarSectionHeading } from "./Sidebar";
import IndexedPage from "./IndexedPage";
import { CompassRose } from "./IslandBrand";
import { useSectionEntrance } from "../lib/useSectionEntrance";
import { useToolbarContribution } from "./toolbar/ToolbarProvider";
import changelog, { type ChangelogEntry } from "../data/changelog";
import { useT } from "../i18n";
import { tagColor } from "../lib/colors";
import { scrollBehavior } from "../lib/motion";
import { seasonTitleStyle } from "../lib/displayTitle";

interface ReleaseGroup {
  major: string;
  version: string;
  entries: ChangelogEntry[];
}

export default function ChangelogView({ toolbarScope, trailing, compact, visible }: SystemPageProps) {
  const { t } = useT();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const scrollRef = useRef<HTMLDivElement>(null);

  // Each major.minor page contains all its patches in changelog order.
  const groups = useMemo(() => {
    const map = new Map<string, ReleaseGroup>();
    for (const entry of changelog) {
      const [major, minor] = entry.version.split(".");
      const version = `${major}.${minor}`;
      const group = map.get(version);
      if (group) group.entries.push(entry);
      else map.set(version, { major, version, entries: [entry] });
    }
    return Array.from(map.values());
  }, []);

  const [activeVersion, setActiveVersion] = useState(groups[0]?.version ?? "");
  const selectedGroup = groups.find((group) => group.version === activeVersion) ?? groups[0];
  const pane = useSectionEntrance(visible, groups.indexOf(selectedGroup));
  const latestVersion = changelog[0]?.version ?? "";
  const majorGroups = useMemo(() => {
    const map = new Map<string, ReleaseGroup[]>();
    for (const group of groups) {
      const list = map.get(group.major);
      if (list) list.push(group);
      else map.set(group.major, [group]);
    }
    return Array.from(map, ([major, items]) => ({ major, items }));
  }, [groups]);
  const selectVersion = useCallback((version: string) => {
    setActiveVersion(version);
    scrollRef.current?.scrollTo({ top: 0, behavior: scrollBehavior() });
  }, []);
  const versions = useMemo(() => groups.map((group, index) => ({
    value: group.version,
    label: index === 0 ? `v${group.version} · ${t["changelog.latest"]}` : `v${group.version}`,
    title: group.entries[0]?.version,
    dividerBefore: index > 0 && group.major !== groups[index - 1].major,
  })), [groups, t]);
  const selectedRange = selectedGroup
    ? selectedGroup.entries.length > 1
      ? `${selectedGroup.entries[selectedGroup.entries.length - 1].date} – ${selectedGroup.entries[0].date}`
      : selectedGroup.entries[0]?.date ?? ""
    : "";

  const toolbar = useMemo(
    () => ({
      title: (
        <>
          <h1 className="min-w-0 truncate" data-tooltip={t["changelog.title"]}>
            {t["changelog.title"]}
          </h1>
          {compact && selectedGroup && (
            <SelectButton
              variant="pill" className="w-36 shrink-0" keyboard
              value={selectedGroup.version} options={versions} ariaLabel={t["changelog.releases"]}
              onChange={selectVersion}
            />
          )}
        </>
      ),
      trailing,
      subtitle: selectedGroup ? (
        <span className="truncate text-caption tabular-nums text-tertiary" data-tooltip={selectedRange}>
          {selectedRange}
        </span>
      ) : undefined,
    }),
    [t, compact, selectedGroup, selectedRange, selectVersion, trailing, versions],
  );
  useToolbarContribution(toolbarScope, toolbar);

  if (!selectedGroup) return null;

  const toggle = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const navigation = !compact && majorGroups.map(({ major, items }) => (
    <div key={major} role="group" aria-label={`v${major}`} className="grid min-w-0 gap-1">
      <SidebarSectionHeading label={`v${major}`} />
      {items.map(group => (
        <NavItem
          key={group.version}
          active={group.version === activeVersion}
          label={`v${group.entries[0]?.version ?? group.version}`}
          trailing={String(group.entries.length)}
          onClick={() => selectVersion(group.version)}
        />
      ))}
    </div>
  ));

  return (
    <IndexedPage
      scrollRef={scrollRef}
      navLabel={t["changelog.releases"]}
      navigation={navigation}
      pageClassName="max-w-6xl"
    >
      <div ref={pane} key={selectedGroup.version} className="mx-auto max-w-[960px] space-y-10">
        {selectedGroup.entries.map((entry, entryIndex) => {
          const version = `v${entry.version}`;
          const changesKey = `changes:${entry.version}`;
          const lead = entryIndex === 0;
          const date = (
            <time dateTime={entry.date} className="text-control tabular-nums tracking-wide text-tertiary" style={seasonTitleStyle}>
              {entry.date}
            </time>
          );
          return (
            <article key={entry.version}>
              {lead ? (
                <header className="mb-5 text-center">
                  <div className="mb-3 flex items-center justify-center gap-3">
                    <DiamondRule />
                    {date}
                    {entry.version === latestVersion && (
                      <GlowBadge tone="accent" intensity={0.35} className="gap-1">
                        <Sparkles size={12} aria-hidden />
                        {t["changelog.latest"]}
                      </GlowBadge>
                    )}
                    <DiamondRule mirror />
                  </div>
                  <div className="relative isolate grid place-items-center py-2">
                    <CompassRose className="pointer-events-none absolute -z-10 size-20 text-[var(--accent-2)] opacity-[calc(.13*var(--grain))] [--cloth:transparent] forced-colors:hidden" />
                    <DisplayTitle as="h2" tier="l" glowColor="var(--accent-muted)" className="text-primary">
                      {version}
                    </DisplayTitle>
                  </div>
                </header>
              ) : (
                <header className="mb-3 flex flex-wrap items-center gap-3">
                  <DisplayTitle as="h2" tier="s" glowColor="var(--accent-muted)" className="text-primary">
                    {version}
                  </DisplayTitle>
                  <DiamondRule mirror />
                  {date}
                </header>
              )}
              <p className={`break-words leading-7 ${lead ? "text-section text-primary" : "text-body text-secondary"}`}>
                {entry.summary}
              </p>

              {!!entry.highlights?.length && (
                <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,19rem),1fr))] items-start gap-4">
                  {entry.highlights.map((highlight, index) => {
                    const key = `highlight:${entry.version}:${index}`;
                    return (
                      <SectionCard
                        key={key}
                        icon={highlight.icon}
                        title={highlight.title}
                        tintColor={tagColor(highlight.palette)}
                        bodyClassName="px-4 pb-3 pt-3"
                      >
                        <p className="text-control leading-relaxed text-secondary">{highlight.description}</p>
                        <ChangeDetails
                          subject={`${version} · ${highlight.title}`}
                          items={highlight.items}
                          label={t["changelog.itemCount"].replace("{count}", String(highlight.items.length))}
                          open={expanded.has(key)}
                          onToggle={() => toggle(key)}
                        />
                      </SectionCard>
                    );
                  })}
                </div>
              )}

              {!!entry.changes?.length && (
                <ChangeDetails
                  subject={version}
                  items={entry.changes}
                  label={t["changelog.showDetails"].replace("{count}", String(entry.changes.length))}
                  open={expanded.has(changesKey)}
                  onToggle={() => toggle(changesKey)}
                />
              )}
            </article>
          );
        })}
      </div>
    </IndexedPage>
  );
}

function ChangeDetails({ subject, items, label, open, onToggle }: {
  subject: string;
  items: string[];
  label: string;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useT();
  const action = open ? t["changelog.hideDetails"] : label;
  return (
    <>
      <Button
        variant="ghost"
        size="xs"
        aria-expanded={open}
        aria-label={`${subject} · ${action}`}
        onClick={onToggle}
        className="mt-2 -ml-2"
      >
        <ChevronDown size={14} className={`transition-transform ${open ? "" : "-rotate-90"}`} />
        {action}
      </Button>
      <Collapse unmountOnExit open={open}>
        <ol className="mt-3 list-decimal space-y-2 break-words pl-6 text-control leading-relaxed text-secondary marker:font-medium marker:text-[var(--accent-text)]">
          {items.map((item, index) => <li key={index} className="pl-1">{item}</li>)}
        </ol>
      </Collapse>
    </>
  );
}
