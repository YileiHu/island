import type { SystemPageProps } from "./SystemPane";
import { Fragment, useMemo, useRef, useState } from "react";
import { ChevronDown, GitCommit, Layers, Sparkles } from "lucide-react";
import GlowBadge from "./GlowBadge";
import NavItem from "./NavItem";
import CollapsibleSidebar from "./CollapsibleSidebar";
import { SidebarNavigation } from "./Sidebar";
import { ModuleSidebar } from "./AppSidebarSlot";
import { useToolbarContribution } from "./toolbar/ToolbarProvider";
import changelog, { type ChangelogEntry, type ChangelogHighlight } from "../data/changelog";
import { useT } from "../i18n";
import { tagColor } from "../lib/colors";
import { scrollBehavior } from "../lib/motion";

interface MajorGroup {
  major: string;
  entries: ChangelogEntry[];
}

export default function ChangelogView({ active, toolbarScope, trailing }: SystemPageProps) {
  const { t } = useT();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const scrollRef = useRef<HTMLDivElement>(null);

  // One page per major release; the four-part patch versions inside it stay
  // stacked so 0.1.0 → 0.1.3 read as one chapter.
  const groups = useMemo<MajorGroup[]>(() => {
    const map = new Map<string, ChangelogEntry[]>();
    for (const entry of changelog) {
      const [major, minor] = entry.version.split(".");
      const key = `${major}.${minor}`;
      const list = map.get(key) ?? [];
      list.push(entry);
      map.set(key, list);
    }
    return Array.from(map, ([major, entries]) => ({ major, entries }));
  }, []);

  const [activeMajor, setActiveMajor] = useState(groups[0]?.major ?? "");
  const selectedGroup = groups.find((group) => group.major === activeMajor) ?? groups[0];
  const latestVersion = changelog[0]?.version ?? "";
  const baselineIndex = groups.findIndex((group) => Number(group.major.split(".")[0]) < 2);
  const selectedRange = selectedGroup
    ? selectedGroup.entries.length > 1
      ? `${selectedGroup.entries[selectedGroup.entries.length - 1].date} – ${selectedGroup.entries[0].date}`
      : selectedGroup.entries[0]?.date ?? ""
    : "";

  const toolbar = useMemo(
    () => ({
      title: (
        <h1 className="min-w-0 truncate" title={t["changelog.title"]}>
          {t["changelog.title"]}
        </h1>
      ),
      trailing,
      subtitle: selectedGroup ? (
        <span className="truncate text-caption tabular-nums text-tertiary" title={selectedRange}>
          v{selectedGroup.major} · {selectedRange}
        </span>
      ) : undefined,
    }),
    [t, selectedGroup, selectedRange, trailing],
  );
  useToolbarContribution(toolbarScope, toolbar);

  if (!selectedGroup) return null;

  const selectMajor = (major: string) => {
    setActiveMajor(major);
    scrollRef.current?.scrollTo({ top: 0, behavior: scrollBehavior() });
  };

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
    <div className="h-full flex">
      <ModuleSidebar active={active}>
        <CollapsibleSidebar>
          <nav>
            <SidebarNavigation className="grid gap-1">
              {groups.map((group, index) => (
                <Fragment key={group.major}>
                  {index === baselineIndex && baselineIndex > 0 && (
                    <div role="separator" className="my-2 border-t border-line/70" />
                  )}
                  <NavItem
                    onClick={() => selectMajor(group.major)}
                    active={activeMajor === group.major}
                    leading={<Layers size={16} />}
                    label={`v${group.major}`}
                    trailing={group.entries[0]?.version ?? ""}
                  />
                </Fragment>
              ))}
            </SidebarNavigation>
          </nav>
        </CollapsibleSidebar>
      </ModuleSidebar>

      <div ref={scrollRef} className="min-w-0 flex-1 overflow-y-auto px-[clamp(16px,3%,44px)] py-8 [scrollbar-gutter:stable]">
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
                <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <h2 className="text-2xl font-semibold leading-tight tabular-nums text-primary">v{entry.version}</h2>
                  {isLatest && (
                    <GlowBadge tone="accent" intensity={0.55} className="gap-1">
                      <Sparkles size={12} />
                      {t["changelog.latest"]}
                    </GlowBadge>
                  )}
                  <span className="ml-auto text-control tabular-nums text-tertiary">{entry.date}</span>
                </div>
                <p className="break-words text-body leading-7 text-secondary">{entry.summary}</p>

                {featured && (
                  <div className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] gap-4">
                    {entry.highlights!.map((highlight, index) => {
                      const key = `highlight:${entry.version}:${index}`;
                      return (
                        <HighlightCard
                          key={key}
                          highlight={highlight}
                          expanded={expanded.has(key)}
                          onToggle={() => toggleHighlightRow(
                            entry.version,
                            index,
                            entry.highlights!.length,
                          )}
                          itemCountLabel={itemCountLabel(highlight.items.length)}
                        />
                      );
                    })}
                  </div>
                )}

                {changes.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => toggle(`changes:${entry.version}`)}
                      aria-expanded={changesOpen}
                      className={`inline-flex items-center gap-1 text-caption tabular-nums text-tertiary hover:text-secondary transition-colors cursor-pointer ${
                        featured ? "mt-3" : "mt-2"
                      }`}
                    >
                      <ChevronDown
                        size={14}
                        className={`transition-transform ${changesOpen ? "" : "-rotate-90"}`}
                      />
                      {changesOpen
                        ? t["changelog.hideDetails"]
                        : t["changelog.showDetails"].replace("{count}", String(changes.length))}
                    </button>
                    {changesOpen && (
                      <ul className="mt-4 space-y-3">
                        {changes.map((change, i) => (
                          <li key={i} className="flex items-start gap-3 text-body leading-relaxed text-secondary">
                            <GitCommit size={14} className="mt-1 flex-shrink-0 text-tertiary" />
                            <span className="min-w-0 flex-1 break-words">{change}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface HighlightCardProps {
  highlight: ChangelogHighlight;
  expanded: boolean;
  onToggle: () => void;
  itemCountLabel: string;
}

function HighlightCard({ highlight, expanded, onToggle, itemCountLabel }: HighlightCardProps) {
  const color = tagColor(highlight.palette);
  const Icon = highlight.icon;
  return (
    <div
      className={`rounded-card border bg-[var(--c-card)] ${
        expanded
          ? "border-[var(--accent-border)]"
          : "card-interactive border-tint/[0.06] hover:border-strong"
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full cursor-pointer items-start gap-3 rounded-card p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      >
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control"
          style={{ color: color.name, backgroundColor: color.bg }}
        >
          <Icon size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-body font-semibold text-primary">
              {highlight.title}
            </span>
            <ChevronDown
              size={14}
              className={`shrink-0 text-muted transition-transform ${expanded ? "rotate-180" : ""}`}
            />
          </span>
          <span className="mt-1 block text-control leading-relaxed text-tertiary">
            {highlight.description}
          </span>
          <span className="mt-2 block text-caption tabular-nums text-tertiary">{itemCountLabel}</span>
        </span>
      </button>
      {expanded && (
        <ul className="space-y-2 pb-4 pl-16 pr-4">
          {highlight.items.map((item, i) => (
            <li key={i} className="flex items-start gap-2 text-control text-tertiary">
              <span
                className="mt-2 h-1 w-1 shrink-0 rounded-full"
                style={{ backgroundColor: color.bar }}
              />
              <span className="min-w-0 flex-1 break-words leading-relaxed">{item}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
