import Collapse from "./Collapse";
import type { SystemPageProps } from "./SystemPane";
import { useCallback, useMemo, useRef, useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import Button from "./Button";
import DisplayTitle from "./DisplayTitle";
import DiamondRule, { ChapterMark } from "./DiamondRule";
import GlowBadge from "./GlowBadge";
import NavItem from "./NavItem";
import SelectButton from "./SelectButton";
import SectionCard from "./SectionCard";
import { SidebarNavigation, SidebarSectionHeading } from "./Sidebar";
import { useCompactPane } from "../lib/useCompactPane";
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

export default function ChangelogView({ toolbarScope, trailing }: SystemPageProps) {
  const { t } = useT();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const scrollRef = useRef<HTMLDivElement>(null);
  const [measurePane, compact] = useCompactPane();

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
      title: compact ? (
        <>
          <h1 className="min-w-0 truncate" data-tooltip={t["changelog.title"]}>
            {t["changelog.title"]}
          </h1>
          {selectedGroup && (
            <SelectButton
              variant="pill" className="w-36 shrink-0" keyboard
              value={selectedGroup.version} options={versions} ariaLabel={t["changelog.releases"]}
              onChange={selectVersion}
            />
          )}
        </>
      ) : (
        <h1 className="min-w-0 truncate" data-tooltip={t["changelog.title"]}>
          {t["changelog.title"]}
        </h1>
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

  // Cards are laid out two per row; opening one fills the row height, so the
  // sibling must open too (and close together) to avoid a stretched blank box.
  const toggleHighlightRow = (version: string, index: number, count: number) => {
    const clicked = `highlight:${version}:${index}`;
    const start = Math.floor(index / 2) * 2;
    setExpanded((prev) => {
      const next = new Set(prev);
      const open = !prev.has(clicked);
      for (let i = start; i < Math.min(start + 2, count); i += 1) {
        const key = `highlight:${version}:${i}`;
        if (open) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  };

  const itemCountLabel = (count: number) =>
    t["changelog.itemCount"].replace("{count}", String(count));

  return (
    <div ref={measurePane} className="h-full w-full">
      <div ref={scrollRef} className="h-full overflow-y-auto [scrollbar-gutter:stable]">
        <div className={`mx-auto flex min-h-full w-full max-w-5xl gap-8 py-8 ${compact ? "px-6" : ""}`}>
          {!compact && (
            <nav aria-label={t["changelog.releases"]}
              className="sticky top-8 ml-6 max-h-[calc(100vh-8rem)] w-40 shrink-0 self-start overflow-y-auto">
              <SidebarNavigation className="grid gap-3">
                {majorGroups.map(({ major, items }) => (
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
                ))}
              </SidebarNavigation>
            </nav>
          )}
          <div className={`min-w-0 flex-1 ${compact ? "" : "pr-6"}`}>
            <div className="mx-auto max-w-4xl">
              {selectedGroup.entries.map((entry, entryIndex) => {
            const changes = entry.changes ?? [];
            const changesOpen = expanded.has(`changes:${entry.version}`);
            const featured = (entry.highlights?.length ?? 0) > 0;
            const isLatest = entry.version === latestVersion;
            return (
              <section
                key={entry.version}
                className={`scroll-mt-6 ${entryIndex > 0 ? "mt-10" : ""}`}
              >
                <div className="mb-3 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                  <ChapterMark />
                  <DisplayTitle
                    as="h2"
                    tier="l"
                    glowColor="var(--accent-muted)"
                    className="text-primary"
                  >
                    v{entry.version}
                  </DisplayTitle>
                  {isLatest && (
                    <GlowBadge tone="accent" intensity={0.55} className="gap-1">
                      <Sparkles size={12} />
                      {t["changelog.latest"]}
                    </GlowBadge>
                  )}
                  <span className="min-w-8 flex-1 text-[var(--accent-text)]">
                    <DiamondRule mirror />
                  </span>
                  <span className="shrink-0 text-control tabular-nums text-tertiary" style={seasonTitleStyle}>
                    {entry.date}
                  </span>
                </div>
                <p className="break-words text-body leading-7 text-secondary">{entry.summary}</p>

                {featured && (
                  <div className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] gap-4">
                    {entry.highlights!.map((highlight, index) => {
                      const key = `highlight:${entry.version}:${index}`;
                      const open = expanded.has(key);
                      const color = tagColor(highlight.palette);
                      const detailLabel = open
                        ? t["changelog.hideDetails"]
                        : t["changelog.showDetails"].replace("{count}", String(highlight.items.length));
                      return (
                        <SectionCard
                          key={key}
                          icon={highlight.icon}
                          title={highlight.title}
                          tintColor={color}
                          bodyClassName="px-4 pb-4 pt-3"
                          headerActions={(
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              aria-expanded={open}
                              aria-label={detailLabel}
                              title={detailLabel}
                              onClick={() => toggleHighlightRow(
                                entry.version,
                                index,
                                entry.highlights!.length,
                              )}
                            >
                              <ChevronDown
                                size={14}
                                className={`transition-transform ${open ? "rotate-180" : ""}`}
                              />
                            </Button>
                          )}
                        >
                          <p className="text-control leading-relaxed text-tertiary">{highlight.description}</p>
                          <p className="mt-2 text-caption tabular-nums text-tertiary">
                            {itemCountLabel(highlight.items.length)}
                          </p>
                          <Collapse unmountOnExit open={open}>
                            <ul className="mt-3 space-y-2">
                              {highlight.items.map((item, i) => (
                                <li key={i} className="flex items-start gap-2 text-control text-tertiary">
                                  <span
                                    aria-hidden
                                    className="mt-[7px] size-1 shrink-0 rotate-45"
                                    style={{ backgroundColor: color.bar }}
                                  />
                                  <span className="min-w-0 flex-1 break-words leading-relaxed">{item}</span>
                                </li>
                              ))}
                            </ul>
                          </Collapse>
                        </SectionCard>
                      );
                    })}
                  </div>
                )}

                {changes.length > 0 && (
                  <>
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-expanded={changesOpen}
                      onClick={() => toggle(`changes:${entry.version}`)}
                      className={`${featured ? "mt-3" : "mt-2"} -ml-3`}
                    >
                      <ChevronDown
                        size={14}
                        className={`transition-transform ${changesOpen ? "" : "-rotate-90"}`}
                      />
                      {changesOpen
                        ? t["changelog.hideDetails"]
                        : t["changelog.showDetails"].replace("{count}", String(changes.length))}
                    </Button>
                    <Collapse unmountOnExit open={changesOpen}>
                      <ol className="relative ml-1.5 mt-4 space-y-3 border-l border-[color:var(--stroke-default)] pl-4">
                        {changes.map((change, i) => (
                          <li key={i} className="relative text-body leading-relaxed text-secondary">
                            <span
                              aria-hidden
                              className="absolute -left-[19px] top-2 size-1.5 rotate-45 bg-[var(--accent-text)] opacity-70"
                            />
                            <span className="block break-words">{change}</span>
                          </li>
                        ))}
                      </ol>
                    </Collapse>
                  </>
                )}
              </section>
            );
          })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
