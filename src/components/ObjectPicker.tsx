import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { CalendarDays, CheckSquare, Command, FileText, LayoutDashboard, Search, Target, type LucideIcon } from "lucide-react";
import { useT } from "../i18n";
import { useSettings } from "../lib/settings";
import { SETTINGS_CATEGORIES, SETTINGS_LABELS } from "../lib/settingsNavigation";
import { useVaultLock } from "../lib/vaultLock";
import { whiteboardsRoot } from "../lib/api";
import { normalizeTargetUrl } from "../lib/canvas/targets";
import { useObjectActions } from "../lib/useObjectActions";
import { parseObjectUri, startObjectDrag, type ObjectTarget } from "../lib/objectLinks";
import { SkeletonRows } from "./Skeleton";
import { useFileHits, useNoteMembership, useSearchInput, useSearchSources } from "../lib/useGlobalSearch";
import { normalizePath, toRelativePath } from "../lib/paths";
import { useWorkspace } from "../lib/workspace/WorkspaceProvider";
import { makeCanvasDoc, makeNoteDoc, makePdfDoc, makeSystemTab, type NoteDocTab, type WorkspaceTab } from "../lib/workspace/types";
import { fileTarget, objectKey, objectKindIcon, objectKindLabel } from "../lib/objects";
import type { FileObjectLocation, ObjectRef } from "../shared/models";
import { searchScore, searchTerms } from "../shared/search";
import Button from "./Button";
import Modal from "./Modal";
import ChipTabs from "./ChipTabs";
import EmptyState from "./EmptyState";
import { useSearchNavigation } from "../lib/useSearchNavigation";
import SearchResultRow from "./SearchResultRow";
import SearchInput from "./SearchInput";
import SelectButton from "./SelectButton";
import SegmentedToggle from "./SegmentedToggle";
import Spinner from "./Spinner";

export const OBJECT_PICKER_WIDTH = "680px";

const categories = ["note", "canvas", "pdf", "capability", "challenge", "artifact", "season", "task", "actions"] as const;
type Category = typeof categories[number] | "growth" | "url";
const icons: Record<Category, LucideIcon> = {
  capability: objectKindIcon("capability"), challenge: objectKindIcon("challenge"),
  artifact: objectKindIcon("artifact"), season: objectKindIcon("season"),
  note: FileText, canvas: LayoutDashboard, pdf: FileText, growth: Target, task: CheckSquare, actions: Command, url: Search,
};
interface Result {
  key: string;
  type: Category;
  title: string;
  detail: string;
  label?: string;
  score: number;
  locations?: { field: string; childId?: string; offset: number }[];
  action?: () => void;
  target?: ObjectTarget;
}

interface PickerProps {
  input: RefObject<HTMLInputElement | null>;
  close: () => void;
  excludeCanvas?: string;
  filesOnly?: boolean;
  onReference?: (uri: string, title: string) => void;
  onUrl?: (url: string) => void;
}

type ModalProps = Omit<PickerProps, "input"> & { open: boolean; title: string; keys?: string };

export function ObjectPickerModal({ open, title, keys, ...picker }: ModalProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <Modal open={open} onClose={picker.close} title={title} size="lg" width={keys ? OBJECT_PICKER_WIDTH : undefined}
      initialFocusRef={input} footer={keys && <span className="text-caption text-muted">{keys}</span>}>
      <div inert={!open}>
        <ObjectPicker input={input} {...picker} />
      </div>
    </Modal>
  );
}

export default function ObjectPicker(props: PickerProps) {
  const { epoch } = useVaultLock();
  return <PickerPanel key={epoch} {...props} />;
}

function PickerPanel({ input, close, excludeCanvas, filesOnly, onReference, onUrl }: PickerProps) {
  const picker = !!onReference;
  const category = (kind: Parameters<typeof objectKindIcon>[0]): Category =>
    picker && (kind === "capability" || kind === "challenge" || kind === "artifact" || kind === "season") ? "growth" : kind;
  const listId = useId();
  const prefix = listId + "-hit-";
  const lock = useVaultLock();
  const options: Category[] = filesOnly ? ["note", "canvas", "pdf"] : onReference
    ? ["note", "canvas", "pdf", "growth", "task", ...(onUrl ? ["url" as const] : [])]
    : [...categories];
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState(false);
  const actions = useObjectActions();
  const { catalog, recentRecords } = actions;
  const { t } = useT();
  const { state, openDoc } = useWorkspace();
  const { pdf, vaults, canvas } = actions.files;
  const { values: { search_result_limit: limit } } = useSettings();
  const [value, setValue] = useState("");
  const [composing, setComposing] = useState(false);
  const [scope, setScope] = useState<Category | null>(null);
  const { raw, query, bodyQuery, commands } = useSearchInput(scope === "url" ? "" : value, composing, !picker);
  const filter = commands ? "actions" : scope;
  const linking = filter === "url";
  const uri = /^island:/i.test(raw) ? raw : "";
  const revision = useRef(0);
  const wantsNotes = !filter || filter === "note";
  const [vault, setVault] = useState("");
  const [field, setField] = useState<"all" | "title" | "content">("all");
  const vaultPath = filter === "note" ? vault || undefined : undefined;
  useLayoutEffect(() => () => { revision.current++; }, [value, filter, composing, vaultPath, field]);
  const includeNames = !uri && (filter === "note" ? field !== "content" : !filter || filter === "canvas");
  const includeBodies = !uri && wantsNotes && (filter !== "note" || field !== "title");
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
  const { files } = useSearchSources(recent);
  const [browse, setBrowse] = useState<NoteDocTab[]>();
  const browseFiles = picker && !raw && !linking;
  useEffect(() => {
    if (!browseFiles) return;
    let stale = false;
    const roots = vaults.filter(v => !v.private && !lock.isPrivate(v.path)).map(v => v.path);
    const requests: Promise<NoteDocTab[]>[] = [];
    for (const root of roots) {
      if (!lock.isLocked(root)) requests.push(window.desktop.getNoteList(root)
        .then(notes => notes.map(n => makeNoteDoc(root, n.path, n.title))));
    }
    Promise.allSettled(requests).then(results => {
      if (stale) return;
      if (results.some(r => r.status === "rejected")) actions.report(null, t["global.failed"]);
      setBrowse(results.flatMap(r => r.status === "fulfilled" ? r.value : []));
    });
    return () => { stale = true; };
  }, [browseFiles, vaults, lock.epoch]);
  const labels = {
    url: t["canvas.pickUrl"], note: t["insert.note"], canvas: t["insert.canvas"], pdf: t["global.pdf"],
    capability: objectKindLabel(t, "capability"), challenge: objectKindLabel(t, "challenge"),
    artifact: objectKindLabel(t, "artifact"), season: objectKindLabel(t, "season"),
    growth: t["nav.growth"], task: t["growth.challenge.tasks"], actions: t["global.actions"], recent: t["global.recent"],
  };
  const waiting = (browseFiles && !browse) || composing || (!!raw && (!query || (includeNames && !names)
    || (includeBodies && !bodies)))
    || (!raw && !commands && !files);
  const terms = useMemo(() => searchTerms(query), [query]);

  const groups = useMemo(() => {
    const hits = new Map<string, Result>();
    const add = (type: Category, key: string, title: string, detail: string, operation: ObjectTarget | (() => void),
      label?: string, score?: number, locations?: Result["locations"]) => {
      if (filesOnly && type !== "note" && type !== "canvas" && type !== "pdf") return;
      if ((filter && filter !== type) || hits.has(key) || (picker && type === "actions")) return;
      const rank = score ?? searchScore(terms, title, detail);
      if (rank >= 0) hits.set(key, { key, type, title, detail, ...(typeof operation === "function" ? { action: operation } : { target: operation }), label, locations, score: rank });
    };
    const navigate = (ref: ObjectRef | FileObjectLocation, hint?: FileObjectLocation) => ({ ref, hint });
    const file = (tab: WorkspaceTab, score: number, snippet?: string) => {
      if (tab.kind !== "note" && tab.kind !== "canvas") return;
      const root = tab.kind === "canvas"
        ? { path: tab.vaultPath, name: t["canvas.section"], private: false }
        : vaults.find(v => normalizePath(v.path) === normalizePath(tab.vaultPath));
      if (tab.kind === "canvas" && excludeCanvas && normalizePath(tab.path) === normalizePath(excludeCanvas)) return;
      if (!root || root.private || lock.isPrivate(root.path) || (vaultPath && normalizePath(vaultPath) !== normalizePath(tab.vaultPath))) return;
      const relative = toRelativePath(tab.path, root.path);
      const collection = filter === "note" ? membership.get(tab.vaultPath)?.get(normalizePath(relative)) : undefined;
      const source = collection ? root.name + " / " + collection : root.name;
      add(tab.kind, tab.id, tab.title, snippet ? source + " · " + snippet : source + " / " + relative, fileTarget(tab), snippet ? t["global.body"] : undefined, score);
    };
    if (composing || (raw && !query)) return [];
    if (uri || linking) return [];
    if (!raw && !commands) {
      for (const key of recentRecords) {
        const item = catalog.get(key);
        if (item) add(category(item.ref.kind), key, item.title, item.detail ?? "",
          navigate(item.ref), item.ref.kind === "season" ? t["growth.season.switcher"] : undefined, 0);
      }
      for (const tab of recent) {
        if (tab.kind === "growth") {
          const item = actions.recentRecord(tab);
          if (item) add(category(item.ref.kind), objectKey(item.ref), item.title, "", navigate(item.ref), objectKindLabel(t, item.ref.kind), 0);
        } else if (tab.kind === "pdf") {
          const doc = pdf.documents.find(d => normalizePath(d.repoPath) === normalizePath(tab.repoPath)
            && normalizePath(d.relPath) === normalizePath(tab.relPath));
          if (doc) add("pdf", tab.id, doc.title, doc.relPath, fileTarget(tab), undefined, 0);
        } else if (tab.kind !== "system" && files?.has(normalizePath(tab.path))) file(tab, 0);
      }
    }
    if (browseFiles) {
      for (const tab of browse ?? []) {
        const score = searchScore(terms, tab.title, toRelativePath(tab.path, tab.vaultPath));
        if (score >= 0) file(tab, score + 1);
      }
      for (const item of canvas.files) file(makeCanvasDoc(whiteboardsRoot, item.path, item.title), 2);
      for (const doc of pdf.documents) {
        const tab = makePdfDoc(doc.repoPath, doc.relPath, doc.title);
        add("pdf", tab.id, tab.title, tab.relPath, fileTarget(tab), undefined, 2);
      }
    }
    if (query && !commands) {
      for (const hit of [...(names?.hits ?? []), ...(bodies?.hits ?? [])]) {
        const make = hit.kind === "canvas" ? makeCanvasDoc : makeNoteDoc;
        file(make(hit.vaultPath, hit.path, hit.title), hit.score, hit.snippet);
      }
      if (!filter || filter === "pdf") for (const doc of pdf.documents) {
        add("pdf", "pdf:" + doc.id, doc.title, doc.relPath, navigate({ kind: "pdf", root: doc.repoPath, path: doc.path }));
      }
    }
    if (!filesOnly && (query || picker) && !commands) {
      for (const { ref, title, detail, task, fields } of catalog.values()) {
        if (!("uid" in ref)) continue;
        const label = ref.kind === "task"
          ? task?.completedAt ? t["growth.tasks.completed"] : task?.scheduledDate ?? undefined
          : objectKindLabel(t, ref.kind);
        const type = category(ref.kind);
        if (filter && filter !== type) continue;
        if (picker || !terms.length || !fields) {
          add(type, objectKey(ref), title, detail ?? "", navigate(ref), label);
          continue;
        }
        const rank = searchScore(terms, title, "");
        const remaining = terms.filter(term => !title.toLowerCase().includes(term));
        const matches = fields.flatMap(({ field, childId, lower, text, summary }) => {
          const offset = terms.reduce((first, term) => {
            const index = lower.indexOf(term);
            return index < 0 ? first : Math.min(first, index);
          }, Infinity);
          return Number.isFinite(offset) ? [{ field, childId, offset, text, lower, summary }] : [];
        });
        if (!remaining.every(term => matches.some(match => match.lower.includes(term)))) continue;
        const best = matches.find(match => remaining.every(term => match.lower.includes(term))) ??
          matches.find(match => remaining.some(term => match.lower.includes(term))) ?? matches[0];
        let snippet = detail ?? "";
        if (best) {
          const start = Math.max(0, best.offset - 32);
          const excerpt = best.text.slice(start, start + 120).replace(/\s+/g, " ");
          snippet = [t[`relations.${best.field}`], best.childId?.slice(0, 8), (start ? "…" : "") + excerpt].filter(Boolean).join(" · ");
        }
        add(type, objectKey(ref), title, snippet, navigate(ref), label,
          rank >= 0 ? rank : remaining.every(term => matches.some(m => m.summary && m.lower.includes(term))) ? 3 : 4,
          matches.map(({ field, childId, offset }) => ({ field, childId, offset })));
      }
    }
    if (!picker) {
      add("actions", "newTask", t["growth.tasks.new"], "", actions.newTask);
      add("actions", "today", t["growth.view.today"], t["nav.growth"], actions.today);
      add("actions", "settings", t["nav.settings"], "", () => openDoc(makeSystemTab("settings")));
      if (query || commands || filter === "actions") {
        for (const category of SETTINGS_CATEGORIES) {
          add("actions", "settings:" + category, t[SETTINGS_LABELS[category]], t["nav.settings"],
            () => openDoc({ ...makeSystemTab("settings"), settingsTarget: { category } }));
        }
      }
    }

    const buckets = new Map<Category | "recent", Result[]>();
    for (const hit of hits.values()) {
      const key = !raw && hit.type !== "actions" && !picker ? "recent" : hit.type;
      const list = buckets.get(key) ?? [];
      list.push(hit);
      buckets.set(key, list);
    }
    return Array.from(buckets, ([key, list]) => {
      list.sort((a, b) => a.score - b.score);
      const count = filter ? limit : key === "recent" ? 6 : 4;
      return { key, total: list.length, rows: list.slice(0, count), more: list.length > count, capped: list.length >= limit };
    }).sort((a, b) => a.rows[0].score - b.rows[0].score);
  }, [composing, raw, query, commands, filter, vaultPath, membership, terms, recent, recentRecords, files, names, bodies, actions, catalog, pdf.documents, vaults, openDoc, t, limit, uri, linking, browseFiles, browse, picker, filesOnly, excludeCanvas, canvas.files, lock]);

  const rows = groups.flatMap(group => group.rows);
  const { positions, current, activeId, onKeyDown, reset } = useSearchNavigation(
    rows, prefix, options, filter, choose, activate,
  );
  function choose(next: Category | null) {
    if (commands && next !== "actions") setValue(raw);
    setUrlError(false);
    setScope(next);
    reset();
    input.current?.focus();
  }
  function submitUrl() {
    const normalized = normalizeTargetUrl(url);
    if (normalized) onUrl?.(normalized);
    else setUrlError(true);
  }
  async function activate(row: Result, other = false) {
    if (row.action) { close(); row.action(); return; }
    const target = row.target;
    if (!target) return;
    const current = ++revision.current;
    if (onReference) {
      const link = await actions.link(target);
      if (link && current === revision.current) onReference(link, row.title);
      return;
    }
    await actions.openTarget(target, other, () => {
      if (current !== revision.current) return false;
      close();
      return true;
    });
  }
  const parsed = parseObjectUri(uri);
  const canFollow = !!parsed && !commands && ("uid" in parsed
    ? !filesOnly && (!filter || filter === category(parsed.kind))
    : !filter || filter === parsed.kind);
  async function submitLink() {
    if (!parsed || !canFollow) return actions.report(null);
    if (onReference) {
      const current = ++revision.current;
      const entry = await actions.lookup(uri);
      if (excludeCanvas && entry?.hint && normalizePath(entry.hint.path) === normalizePath(excludeCanvas)) return actions.report(null);
      const title = entry?.title;
      if (title && current === revision.current) onReference(uri, title);
      return;
    }
    void actions.openTarget(uri);
    close();
  }
  const placeholder = linking ? t["canvas.urlPlaceholder"] : picker ? t["insert.search"] : t["global.placeholder"];
  return (
    <div className="flex flex-col gap-3">
      <SearchInput ref={input} autoFocus={picker} value={linking ? url : value} maxLength={linking ? undefined : 256} placeholder={placeholder}
        aria-label={placeholder} role={linking ? undefined : "combobox"} aria-expanded={!linking} aria-controls={listId}
        aria-activedescendant={activeId}
        onChange={text => { if (linking) { setUrl(text); setUrlError(false); } else setValue(text); reset(); }}
        onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
        onKeyDown={event => {
          if (composing || event.nativeEvent.isComposing) return;
          if (event.key === "Enter" && (linking || uri)) {
            event.preventDefault();
            if (linking) submitUrl();
            else void submitLink();
          } else onKeyDown(event);
        }} />
      <ChipTabs collapse items={options.map(key => ({ key, label: labels[key] }))} value={filter}
        allLabel={t["growth.activity.all"]} onChange={choose} />
      {linking && <div className="flex items-center justify-end gap-2">
        {urlError && <span role="alert" className="text-caption text-danger">{t["canvas.urlInvalid"]}</span>}
        <Button size="sm" onClick={submitUrl}>{t["canvas.linkUrl"]}</Button>
      </div>}
      {filter === "note" && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SelectButton variant="pill" className="max-w-56" value={vault} emptyLabel={t["global.allVaults"]}
            options={vaults.filter(v => !v.private && !lock.isPrivate(v.path)).map(v => ({ value: v.path, label: v.name, title: v.path }))}
            onChange={next => { setVault(next); reset(); input.current?.focus(); }} />
          <SegmentedToggle value={field} label={t["vault.searchScope"]}
            onChange={next => { setField(next); reset(); input.current?.focus(); }}
            options={[
              { value: "all", label: t["growth.activity.all"] },
              { value: "title", label: t["vault.scopeTitle"] },
              { value: "content", label: t["vault.scopeContent"] },
            ]} />
        </div>
      )}
      <div hidden={linking} id={listId} role="listbox" aria-label={t["global.title"]} aria-busy={waiting}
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
                <SearchResultRow key={row.key} id={prefix + positions.get(row.key)}
                  icon={Icon} title={row.title} detail={row.detail} terms={terms} active={active}
                  menuItems={!picker && row.target ? actions.menu(row.target, other => void activate(row, other), undefined, close) : undefined}
                  onDragStart={!picker && row.target ? event => {
                    startObjectDrag(event.dataTransfer, row.target!, row.title);
                    requestAnimationFrame(close);
                  } : undefined}
                  onSelect={() => activate(row)} label={row.label ?? (key === "recent" ? labels[row.type] : undefined)}
                />
              );
            })}
            {filter && capped && <div className="text-caption text-muted">{t["global.partial"]}</div>}
          </div>
        ))}
        {waiting && !rows.length && <SkeletonRows />}
        {waiting && !!rows.length && <div className="flex justify-center py-3"><Spinner /></div>}
        {!waiting && !rows.length && <EmptyState size="card" icon={<Search size={20} />}
          text={canFollow ? (picker ? t["object.select"] : t["object.enter"]) : raw || picker ? t["global.empty"] : t["global.noRecent"]} />}
      </div>
    </div>
  );
}
