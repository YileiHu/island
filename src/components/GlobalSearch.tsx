import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { CalendarDays, CheckSquare, Command, FileText, Globe, LayoutDashboard, Search, Target, type LucideIcon } from "lucide-react";
import { useT } from "../i18n";
import { useSettings } from "../lib/settings";
import { SETTINGS_CATEGORIES, SETTINGS_LABELS } from "../lib/settingsNavigation";
import { useToast } from "../lib/toast";
import { useFileHits, useNoteMembership, useSearchInput, useSearchSources } from "../lib/useGlobalSearch";
import { normalizePath, toRelativePath } from "../lib/paths";
import { useWorkspace } from "../lib/workspace/WorkspaceProvider";
import { makeCanvasDoc, makeNoteDoc, makePdfDoc, makeSystemTab, type WorkspaceTab } from "../lib/workspace/types";
import { resolveGrowthTab } from "../lib/workspace/tabRegistry";
import { searchScore, searchTerms } from "../shared/search";
import { useGrowth } from "./growth/GrowthProvider";
import { useLibraryData } from "./library/LibraryDataProvider";
import Button from "./Button";
import ChipTabs from "./ChipTabs";
import EmptyState from "./EmptyState";
import ItemRow from "./ItemRow";
import Modal from "./Modal";
import SearchHighlight from "./SearchHighlight";
import SearchInput from "./SearchInput";
import SelectButton from "./SelectButton";
import SegmentedToggle from "./SegmentedToggle";
import Spinner from "./Spinner";

const categories = ["note", "canvas", "pdf", "web", "growth", "task", "actions"] as const;
type Category = typeof categories[number];
const icons: Record<Category, LucideIcon> = {
  note: FileText, canvas: LayoutDashboard, pdf: FileText, web: Globe, growth: Target, task: CheckSquare, actions: Command,
};
interface Result {
  key: string;
  type: Category;
  title: string;
  detail: string;
  label?: string;
  score: number;
  open: () => void;
}

export default function GlobalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  return (
    <Modal open={open} onClose={onClose} title={t["global.title"]} width="680px" initialFocusRef={input}
      footer={<span className="text-caption text-muted">{t["global.keys"]}</span>}>
      {/* Modal unmounts the panel after its exit animation. */}
      <div inert={!open}>
        <SearchPanel input={input} close={onClose} />
      </div>
    </Modal>
  );
}

function SearchPanel({ input, close }: { input: RefObject<HTMLInputElement | null>; close: () => void }) {
  const { t } = useT();
  const { state, openDoc } = useWorkspace();
  const { pdf, vaults, resourceLib } = useLibraryData();
  const growth = useGrowth();
  const toast = useToast();
  const { values: { search_result_limit: limit } } = useSettings();
  const [value, setValue] = useState("");
  const [composing, setComposing] = useState(false);
  const [scope, setScope] = useState<Category | null>(null);
  const [selected, setSelected] = useState("");
  const { raw, query, bodyQuery, commands } = useSearchInput(value, composing);
  const filter = commands ? "actions" : scope;
  const wantsNotes = !filter || filter === "note";
  const [vault, setVault] = useState("");
  const [field, setField] = useState<"all" | "title" | "content">("all");
  const vaultPath = filter === "note" && vault ? vault : undefined;
  const includeNames = filter === "note" ? field !== "content" : !filter || filter === "canvas";
  const includeBodies = wantsNotes && (filter !== "note" || field !== "title");
  const names = useFileHits({ query: includeNames ? query : "", content: false, vaultPath,
    titleOnly: filter === "note" && field === "title" });
  const bodies = useFileHits({ query: includeBodies ? bodyQuery : "", content: true, vaultPath });
  const roots = useMemo(() => filter === "note"
    ? [...new Set([...(names?.hits ?? []), ...(bodies?.hits ?? [])].filter(hit => hit.kind === "note").map(hit => hit.vaultPath))]
    : [], [filter, names, bodies]);
  const membership = useNoteMembership(roots);
  const recent = useMemo(() => {
    const tabs = new Map(state.tabs.map(tab => [tab.id, tab]));
    return [...state.recent.map(id => tabs.get(id)), ...state.closed.map(entry => entry.tab)]
      .filter((tab): tab is WorkspaceTab => !!tab && tab.kind !== "system" && !(tab.kind === "note" && tab.origin === "diary"))
      .slice(0, 12);
  }, [state.recent, state.tabs, state.closed]);
  const complete = resourceLib.loaded && !resourceLib.loadFailed && !resourceLib.debouncedQuery.trim()
    && resourceLib.selectedCollectionId === null && resourceLib.resources.length === resourceLib.totalCount;
  const needWeb = !!query && (!filter || filter === "web");
  const { resources: fetched, files } = useSearchSources(recent, needWeb && !complete);
  const resources = complete ? resourceLib.resources : fetched;
  const labels = {
    note: t["insert.note"], canvas: t["insert.canvas"], pdf: t["global.pdf"], web: t["global.web"],
    growth: t["nav.growth"], task: t["settings.growthCountTasks"], actions: t["global.actions"], recent: t["global.recent"],
  };
  const waiting = composing || (!!raw && (!query || (includeNames && !names)
    || (includeBodies && !bodies) || ((!filter || filter === "web") && !resources)))
    || (!raw && !commands && !files);
  const terms = useMemo(() => searchTerms(query), [query]);

  const groups = useMemo(() => {
    const hits = new Map<string, Result>();
    const add = (type: Category, key: string, title: string, detail: string, open: () => void,
      label?: string, score?: number) => {
      if ((filter && filter !== type) || hits.has(key)) return;
      const rank = score ?? searchScore(terms, title, detail);
      if (rank >= 0) hits.set(key, { key, type, title, detail, open, label, score: rank });
    };
    const file = (tab: WorkspaceTab, score: number, snippet?: string) => {
      if (tab.kind !== "note" && tab.kind !== "canvas") return;
      const root = vaults.find(v => normalizePath(v.path) === normalizePath(tab.vaultPath));
      if (!root || root.private || (vaultPath && normalizePath(vaultPath) !== normalizePath(tab.vaultPath))) return;
      const relative = toRelativePath(tab.path, root.path);
      const collection = filter === "note" ? membership.get(tab.vaultPath)?.get(normalizePath(relative)) : undefined;
      const source = collection ? root.name + " / " + collection : root.name;
      add(tab.kind, tab.id, tab.title, snippet ? source + " · " + snippet : source + " / " + relative, async () => {
        const valid = await window.desktop.restoreVaultFiles(root.path, [tab.path]).catch(() => []);
        if (valid.length) openDoc(tab);
        else toast(t["global.missing"], "error");
      }, snippet ? t["global.body"] : undefined, score);
    };
    if (composing || (raw && !query)) return [];
    if (!raw && !commands) {
      for (const tab of recent) {
        if (tab.kind === "growth") {
          const { selected, challenge, artifact } = resolveGrowthTab(growth.data, tab);
          const title = selected?.name ?? challenge?.title ?? artifact?.title;
          if (title) add("growth", tab.id, title, "", () => openDoc({ ...tab, title }), undefined, 0);
        } else if (tab.kind === "pdf") {
          const doc = pdf.documents.find(d => normalizePath(d.repoPath) === normalizePath(tab.repoPath)
            && normalizePath(d.relPath) === normalizePath(tab.relPath));
          if (doc) add("pdf", tab.id, doc.title, doc.relPath, () => openDoc({ ...tab, title: doc.title }), undefined, 0);
        } else if (tab.kind !== "system" && files?.has(normalizePath(tab.path))) file(tab, 0);
      }
    }
    if (query && !commands) {
      for (const hit of [...(names?.hits ?? []), ...(bodies?.hits ?? [])]) {
        const make = hit.kind === "canvas" ? makeCanvasDoc : makeNoteDoc;
        file(make(hit.vaultPath, hit.path, hit.title), hit.score, hit.snippet);
      }
      if (!filter || filter === "pdf") for (const doc of pdf.documents) {
        add("pdf", "pdf:" + doc.id, doc.title, doc.relPath, () => openDoc(makePdfDoc(doc.repoPath, doc.relPath, doc.title)));
      }
      if (needWeb) for (const item of resources ?? []) {
        add("web", "web:" + item.id, item.title || item.url, [item.url, item.description, item.notes].filter(Boolean).join(" · "),
          () => void window.desktop.openUrl(item.url).catch(() => toast(t["global.missing"], "error")));
      }
      for (const c of growth.capabilities) add("growth", "cap:" + c.id, c.name, c.evidenceDefinition,
        () => growth.openCapabilityById(c.id), t["growth.view.capabilities"]);
      for (const c of growth.challenges) add("growth", "challenge:" + c.id, c.title, [c.description, c.criteria].filter(Boolean).join(" · "),
        () => growth.openChallenge(c), t["growth.challenges"]);
      for (const a of growth.artifacts) add("growth", "art:" + a.id, a.title, a.note, () => growth.openArtifact(a), t["growth.artifacts"]);
      for (const s of growth.seasons) add("growth", "season:" + s.id, s.title, s.startDate + " – " + s.endDate,
        () => growth.visit("challenges", s.id), t["growth.season.switcher"]);
      if (!filter || filter === "task") for (const list of [growth.tasks.open, growth.tasks.completed]) {
        for (const task of list) add("task", "task:" + task.id, task.title, task.notes, () => growth.openTask(task),
          task.completedAt ? t["growth.tasks.completed"] : task.scheduledDate ?? undefined);
      }
    }
    add("actions", "newTask", t["growth.tasks.new"], "", () => growth.openNewTask());
    add("actions", "today", t["growth.view.today"], t["nav.growth"], () => growth.visit("today"));
    add("actions", "settings", t["nav.settings"], "", () => openDoc(makeSystemTab("settings")));
    if (query || commands || filter === "actions") {
      for (const category of SETTINGS_CATEGORIES) {
        add("actions", "settings:" + category, t[SETTINGS_LABELS[category]], t["nav.settings"],
          () => openDoc({ ...makeSystemTab("settings"), settingsTarget: { category } }));
      }
    }

    const buckets = new Map<Category | "recent", Result[]>();
    for (const hit of hits.values()) {
      const key = !raw && hit.type !== "actions" ? "recent" : hit.type;
      const list = buckets.get(key) ?? [];
      list.push(hit);
      buckets.set(key, list);
    }
    return Array.from(buckets, ([key, list]) => {
      list.sort((a, b) => a.score - b.score);
      const count = filter ? limit : key === "recent" ? 6 : 4;
      return { key, total: list.length, rows: list.slice(0, count), more: list.length > count, capped: list.length >= limit };
    }).sort((a, b) => a.rows[0].score - b.rows[0].score);
  }, [composing, raw, query, commands, filter, vaultPath, membership, terms, recent, files, resources, needWeb, names, bodies, growth, pdf.documents, vaults, openDoc, toast, t, limit]);

  const rows = groups.flatMap(group => group.rows);
  const positions = new Map(rows.map((row, i) => [row.key, i]));
  const index = positions.get(selected) ?? 0;
  const current = rows[index];
  useEffect(() => {
    document.getElementById("global-hit-" + index)?.scrollIntoView({ block: "nearest" });
  }, [index, current?.key, groups.length]);
  function choose(next: Category | null) {
    if (commands && next !== "actions") setValue(raw);
    setScope(next);
    setSelected("");
    input.current?.focus();
  }
  function activate(row: Result) {
    close();
    row.open();
  }

  return (
    <div className="flex flex-col gap-3">
      <SearchInput ref={input} value={value} maxLength={256} placeholder={t["global.placeholder"]}
        aria-label={t["global.title"]} role="combobox" aria-expanded aria-controls="global-results"
        aria-activedescendant={current ? "global-hit-" + index : undefined}
        onChange={text => { setValue(text); setSelected(""); }}
        onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || composing || event.ctrlKey || event.altKey || event.metaKey) return;
          if (event.key === "Tab") {
            event.preventDefault();
            const options = [null, ...categories];
            choose(options[(options.indexOf(filter) + (event.shiftKey ? -1 : 1) + options.length) % options.length]);
          } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const delta = event.key === "ArrowDown" ? 1 : -1;
            if (rows.length) setSelected(rows[(index + rows.length + delta) % rows.length].key);
          } else if (event.key === "Enter" && current) {
            event.preventDefault();
            activate(current);
          }
        }} />
      <ChipTabs collapse items={categories.map(key => ({ key, label: labels[key] }))} value={filter}
        allLabel={t["growth.activity.all"]} onChange={choose} />
      {filter === "note" && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SelectButton variant="pill" className="max-w-56" value={vault} emptyLabel={t["global.allVaults"]}
            options={vaults.filter(v => !v.private).map(v => ({ value: v.path, label: v.name, title: v.path }))}
            onChange={next => { setVault(next); setSelected(""); input.current?.focus(); }} />
          <SegmentedToggle value={field} label={t["vault.searchScope"]}
            onChange={next => { setField(next); setSelected(""); input.current?.focus(); }}
            options={[
              { value: "all", label: t["growth.activity.all"] },
              { value: "title", label: t["vault.scopeTitle"] },
              { value: "content", label: t["vault.scopeContent"] },
            ]} />
        </div>
      )}
      <div id="global-results" role="listbox" aria-label={t["global.title"]} aria-busy={waiting}
        className="h-[min(42vh,400px)] overflow-y-auto space-y-3">
        {groups.map(({ key, rows: items, more, capped, total }) => (
          <div key={key} role="group" aria-label={labels[key]}>
            <div className="flex items-center justify-between px-2 pb-1 text-caption text-muted">
              <span>{labels[key]}{raw && <span className="ml-2 tabular-nums">{Math.min(total, limit)}{capped && "+"}</span>}</span>
              {more && !filter && key !== "recent" &&
                <Button variant="ghost" size="xs" onClick={() => choose(key)}>{t["global.more"]}</Button>}
            </div>
            {items.map(row => {
              const Icon = row.key === "today" ? CalendarDays : icons[row.type];
              const active = row.key === current?.key;
              return (
                <ItemRow key={row.key} id={"global-hit-" + positions.get(row.key)} role="option" tabIndex={-1}
                  tooltip={row.detail || row.title} aria-selected={active} selected={active} onPrimaryClick={() => activate(row)}
                  leading={<Icon size={16} className="shrink-0 text-muted" />}
                  title={<>
                    <span className="block truncate"><SearchHighlight text={row.title} terms={terms} /></span>
                    {row.detail && <span className="block truncate text-caption text-muted">
                      <SearchHighlight text={row.detail.slice(0, 300)} terms={terms} />
                    </span>}
                  </>}
                  trailing={(row.label || key === "recent") && <span className="text-caption text-muted">{row.label ?? labels[row.type]}</span>}
                />
              );
            })}
            {filter && capped && <div className="text-caption text-muted">{t["global.partial"]}</div>}
          </div>
        ))}
        {waiting && <div className="flex justify-center py-3"><Spinner /></div>}
        {!waiting && !rows.length && <EmptyState size="card" icon={<Search size={20} />}
          text={raw ? t["global.empty"] : t["global.noRecent"]} />}
      </div>
    </div>
  );
}
