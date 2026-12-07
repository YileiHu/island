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

interface MajorGroup {
  major: string;
  entries: ChangelogEntry[];
}

export default function ChangelogView({ active }: { active: boolean }) {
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
        <span className="min-w-0 truncate text-body font-medium text-primary">
          {t["changelog.title"]}
        </span>
      ),
      subtitle: selectedGroup ? (
        <span className="text-caption text-muted whitespace-nowrap">
          v{selectedGroup.major} · {selectedRange}
        </span>
      ) : undefined,
    }),
    [t, selectedGroup, selectedRange],
  );
  useToolbarContribution("module:changelog", toolbar);

  if (!selectedGroup) return null;

  const selectMajor = (major: string) => {
    setActiveMajor(major);
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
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
            <SidebarNavigation className="grid gap-0.5">
              {groups.map((group, index) => (
                <Fragment key={group.major}>
                  {index === baselineIndex && baselineIndex > 0 && (
                    <div role="separator" className="my-2 border-t border-line/70" />
                  )}
                  <NavItem
                    onClick={() => selectMajor(group.major)}
                    active={activeMajor === group.major}
                    leading={<Layers size={14} />}
                    label={`v${group.major}`}
                    trailing={group.entries[0]?.version ?? ""}
                  />
                </Fragment>
              ))}
            </SidebarNavigation>
          </nav>
        </CollapsibleSidebar>
      </ModuleSidebar>

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-8">
        <div className="max-w-3xl">

          {selectedGroup.entries.map((entry, entryIndex) => {
            const changes = entry.changes ?? [];
            const changesOpen = expanded.has(`changes:${entry.version}`);
            const featured = (entry.highlights?.length ?? 0) > 0;
            const isLatest = entry.version === latestVersion;
            return (
              <section
                key={entry.version}
                className={`scroll-mt-6 ${entryIndex > 0 ? "mt-6 border-t border-line/60 pt-6" : ""}`}
              >
                <div className="mb-2.5 flex items-center gap-2">
                  <GlowBadge tone="accent" intensity={0.55} className="font-semibold">
                    v{entry.version}
                  </GlowBadge>
                  {isLatest && (
                    <span className="inline-flex items-center gap-1 text-meta text-faint">
                      <Sparkles size={12} />
                      {t["changelog.latest"]}
                    </span>
                  )}
                  <span className="ml-auto text-caption text-muted">{entry.date}</span>
                </div>
                <p className="text-body leading-relaxed text-secondary">{entry.summary}</p>

                {featured && (
                  <div className="mt-4 grid grid-cols-2 gap-2.5">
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
                      className={`inline-flex items-center gap-1 text-caption text-muted hover:text-secondary transition-colors cursor-pointer ${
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
                      <ul className="mt-3 space-y-2">
                        {changes.map((change, i) => (
                          <li key={i} className="flex items-start gap-2 text-body text-muted">
                            <GitCommit size={14} className="mt-0.5 flex-shrink-0 text-faint" />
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
          ? "border-strong shadow-popover"
          : "card-interactive border-strong/50 hover:border-strong"
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full items-start gap-3 p-3.5 text-left cursor-pointer"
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
          <span className="mt-0.5 block text-caption leading-relaxed text-muted">
            {highlight.description}
          </span>
          <span className="mt-1.5 block text-meta text-faint">{itemCountLabel}</span>
        </span>
      </button>
      {expanded && (
        <ul className="space-y-1.5 border-t border-line/60 px-3.5 py-3">
          {highlight.items.map((item, i) => (
            <li key={i} className="flex items-start gap-2 text-caption text-muted">
              <span
                className="mt-[7px] h-1 w-1 shrink-0 rounded-full"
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
