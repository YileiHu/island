import { libraryId, whiteboardsRoot } from "../lib/api";
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Command, LayoutGrid, RadioTower, Search } from "lucide-react";
import { GROWTH_VIEW_META } from "../lib/growthViewMeta";
import { useT } from "../i18n";
import { useSettings } from "../lib/settings";
import { SETTINGS_CATEGORIES, SETTINGS_LABELS } from "../lib/settingsNavigation";
import { useObjectActions } from "../lib/useObjectActions";
import { parseObjectUri, startObjectDrag, type ObjectTarget } from "../lib/objectLinks";
import { SkeletonRows } from "./Skeleton";
import { useFileHits, useMediaSearch, useNoteMembership, useSearchInput, useSearchSources } from "../lib/useGlobalSearch";
import { normalizePath, toRelativePath } from "../lib/paths";
import { useWorkspace } from "../lib/workspace/WorkspaceProvider";
import { makeCanvasDoc, makeNoteDoc, makePdfDoc, makeSystemTab, type NoteDocTab, type WorkspaceTab } from "../lib/workspace/types";
import { fileTarget, objectKey, objectKindIcon, objectKindLabel } from "../lib/objects";
import type { ObjectKind } from "../shared/models";
import { useMediaRevision } from "../lib/mediaAccess";
import { searchScore, searchTerms } from "../shared/search";
import Button from "./Button";
import Modal from "./Modal";
import NavItem from "./NavItem";
import { SidebarNavigation, SidebarSectionHeading } from "./Sidebar";
import { useElementSize } from "./useElementSize";
import EmptyState from "./EmptyState";
import { useSearchNavigation } from "../lib/useSearchNavigation";
import SearchResultRow from "./SearchResultRow";
import MediaPickerGrid from "./MediaPickerGrid";
import PageControls from "./PageControls";
import MonthJump from "./MonthJump";
import { monthOffset, useGalleryMonthLabel } from "../lib/galleryMonths";
import SearchInput from "./SearchInput";
import SelectButton from "./SelectButton";
import SegmentedToggle from "./SegmentedToggle";
import Spinner from "./Spinner";
import desk from "./Desk.module.css";
import receiver from "./SearchReceiver.module.css";

export const OBJECT_PICKER_WIDTH = "clamp(640px, 70vw, 760px)";

type Category = ObjectKind | "actions";
const fileGroups = [{ label: "global.library", kinds: ["note", "canvas", "pdf", "media"] }] as const;
const objectGroups = [...fileGroups,
  { label: "nav.growth", kinds: ["capability", "challenge", "artifact", "season", "task"] },
] as const;
const searchGroups = [...objectGroups, { label: "global.system", kinds: ["actions"] }] as const;
const groupPreview = 4;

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
  active?: boolean;
  input: RefObject<HTMLInputElement | null>;
  close: () => void;
  excludeCanvas?: string;
  filesOnly?: boolean;
  onReference?: (uri: string, title: string) => void;
}

type ModalProps = Omit<PickerProps, "input" | "active"> & { open: boolean; title: string; keys?: string };

// The first stop is "All". Each other stop follows the same order as Tab.
const TuningDial = memo(function TuningDial({ stop, intervals }: { stop: number; intervals: number }) {
  const bearing = (step: number) => -60 + 120 * step / intervals;
  return (
    <div aria-hidden className={receiver.dial}>
      <svg viewBox="0 0 144 80" fill="none" stroke="currentColor" strokeLinecap="round">
        <path d="M18.3 38A62 62 0 0 1 125.7 38 M29.6 44.5A49 49 0 0 1 114.4 44.5" opacity=".5" />
        {Array.from({ length: intervals * 4 + 1 }, (_, i) => (
          <path key={i} transform={`rotate(${bearing(i / 4)} 72 69)`}
            d={i % 4 ? "M72 10v3" : "M72 10v7"} strokeWidth={i % 4 ? .8 : 1.8} />
        ))}
        {/* An engraved radio mast on the headland, behind the moving hand. */}
        <g strokeWidth="1.2" strokeLinejoin="round" opacity=".68">
          <path d="M22 57h100M33 61h22m35 0h21M39 65h9m48 0h7M43 57l9-4 6 1 8-4h12l5 3 4-1 13 5" />
          <path d="M67 50l5-18 5 18m-8-7 8 7m-2-7-8 7m3-10h4M66 29a6 6 0 0 0 0 8m12 0a6 6 0 0 0 0-8M63 26a10 10 0 0 0 0 14m18 0a10 10 0 0 0 0-14" />
          <circle cx="72" cy="32" r="1.5" fill="currentColor" />
        </g>
        <g className={receiver.needle} style={{ transform: `rotate(${bearing(stop)}deg)` }}>
          <path d="M72 9l1.5 60h-3Z" fill="currentColor" strokeWidth=".6" />
          <circle cx="72" cy="10" r="1.8" fill="currentColor" />
        </g>
      </svg>
    </div>
  );
});

function ReceiverKeys() {
  const { t } = useT();
  const shortcuts = [
    [["↑", "↓"], t["global.keySelect"]], [["Enter"], t["global.keyOpen"]],
    [["Tab"], t["global.keyFilter"]], [[">"], t["global.keyActions"]], [["Esc"], t["common.close"]],
  ] as const;
  return (
    <div className={`${receiver.keys} flex w-full flex-wrap items-center justify-center gap-x-4 gap-y-2 text-caption text-secondary`}>
      <span className={receiver.grille} aria-hidden />
      {shortcuts.map(([keys, label]) => (
        <span key={keys[0]} className="flex items-center gap-1">
          {keys.map(key => <kbd key={key} className="surface-raised rounded-chip border border-[var(--inset-border)] px-1.5 py-0.5 font-sans text-meta">{key}</kbd>)}
          {label}
        </span>
      ))}
    </div>
  );
}

function ResultCounter({ position, count }: { position: number; count: number }) {
  const { t } = useT();
  const label = t["global.position"].replace("{current}", String(position)).replace("{total}", String(count));
  return (
    <span className={`${receiver.counter} font-mono tabular-nums`} role="img" aria-label={label} data-tooltip={label}>
      <strong>{position}</strong> / {count}
    </span>
  );
}

export function ObjectPickerModal({ open, title, keys, ...picker }: ModalProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <Modal open={open} onClose={picker.close} title={title} icon={Search} size="lg"
      width={picker.onReference ? OBJECT_PICKER_WIDTH : "clamp(660px, 72vw, 828px)"}
      initialFocusRef={input} footer={picker.onReference ? keys && <span className="text-caption text-tertiary">{keys}</span> : <ReceiverKeys />}>
      <div inert={!open}>
        <ObjectPicker active={open} input={input} {...picker} />
      </div>
    </Modal>
  );
}

export default function ObjectPicker(props: PickerProps) {
  const { relationScope } = useObjectActions();
  return <PickerPanel key={relationScope} {...props} />;
}

function PickerPanel({ active = true, input, close, excludeCanvas, filesOnly, onReference }: PickerProps) {
  const picker = !!onReference;
  const listId = useId();
  const prefix = listId + "-hit-";
  const categories = filesOnly ? fileGroups : picker ? objectGroups : searchGroups;
  const options = useMemo(() => categories.flatMap<Category>(group => group.kinds), [categories]);
  const [measure, { width, height }] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const compact = width > 0 && width < 600;
  const [measureResults, { width: resultsWidth, height: resultsHeight }] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const monthLabel = useGalleryMonthLabel();
  const activeType = useRef<HTMLButtonElement>(null);
  const actions = useObjectActions();
  const { catalog, recentRecords } = actions;
  const { t } = useT();
  const { state, openDoc } = useWorkspace();
  const { pdf, vaults, canvas } = actions.files;
  const { values: { search_result_limit: limit } } = useSettings();
  const [value, setValue] = useState("");
  const [composing, setComposing] = useState(false);
  const [scope, setScope] = useState<Category | null>(null);
  const { raw, query, bodyQuery, commands } = useSearchInput(value, composing, !picker);
  const filter = commands ? "actions" : scope;
  useLayoutEffect(() => {
    if (active) activeType.current?.scrollIntoView({ block: "nearest" });
  }, [active, compact, filter, height]);
  const uri = /^island:/i.test(raw) ? raw : "";
  const revision = useRef(0);
  const wantsNotes = !filter || filter === "note";
  const [vault, setVault] = useState("");
  const [field, setField] = useState<"all" | "title" | "content">("all");
  const vaultPath = filter === "note" ? vault || undefined : undefined;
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
  const browseFiles = active && picker && !raw && !composing && filter !== "media";
  // Account for duplicates in the recent list, an excluded canvas and one
  // extra result to decide whether the category has a “more” action.
  const browseLimit = (filter ? limit : groupPreview) + recent.length + 2;
  const noteLimit = browseFiles && wantsNotes ? browseLimit : 0;
  const mediaActive = active && filter === "media" && !uri && !composing;
  const mediaRevision = useMediaRevision(mediaActive);
  const media = useMediaSearch(mediaActive && (!raw || !!query), query, mediaRevision, resultsWidth, resultsHeight);
  const { data: mediaPage, switching } = media;
  const mediaRows = mediaPage?.rows;
  useLayoutEffect(() => () => { revision.current++; },
    [active, value, filter, composing, vaultPath, field, excludeCanvas, filesOnly, mediaActive && mediaRevision, mediaPage?.page]);
  const mediaByKey = useMemo(() => new Map(mediaRows?.map(item => [objectKey(item.ref), item])), [mediaRows]);
  useEffect(() => {
    if (!noteLimit) return;
    let stale = false;
    const roots = vaults.map(v => v.path).filter(root => !vaultPath || normalizePath(root) === normalizePath(vaultPath));
    const requests: Promise<NoteDocTab[]>[] = [];
    for (const root of roots) {
      requests.push(window.desktop.getNoteList(libraryId(root), noteLimit)
        .then(notes => notes.map(n => makeNoteDoc(root, n.path, n.title))));
    }
    Promise.allSettled(requests).then(results => {
      if (stale) return;
      if (results.some(r => r.status === "rejected")) actions.report(null, t["global.failed"]);
      setBrowse(results.flatMap(r => r.status === "fulfilled" ? r.value : []));
    });
    return () => { stale = true; };
  }, [noteLimit, vaultPath, vaults]);
  function categoryLabel(key: Category | "recent") {
    if (key === "recent") return t["global.recent"];
    if (key === "actions") return t["global.actions"];
    return objectKindLabel(t, key);
  }
  const waiting = filter === "media" ? mediaActive && !mediaRows : (!!noteLimit && !browse) || composing || (!!raw && (!query || (includeNames && !names)
    || (includeBodies && !bodies)))
    || (!raw && !commands && !files);
  const terms = useMemo(() => searchTerms(query), [query]);

  const groups = useMemo(() => {
    const hits = new Map<string, Result>();
    const add = (type: Category, key: string, title: string, detail: string, operation: ObjectTarget | (() => void),
      label?: string, score?: number, locations?: Result["locations"]) => {
      if ((filter && filter !== type) || hits.has(key) || !options.includes(type)) return;
      const rank = score ?? searchScore(terms, title, detail);
      if (rank >= 0) hits.set(key, { key, type, title, detail, ...(typeof operation === "function" ? { action: operation } : { target: operation }), label, locations, score: rank });
    };
    const navigate = (ref: ObjectTarget["ref"]): ObjectTarget => ({ ref });
    const file = (tab: WorkspaceTab, score: number, snippet?: string) => {
      if (tab.kind !== "note" && tab.kind !== "canvas") return;
      const root = tab.kind === "canvas"
        ? { path: tab.vaultPath, name: t["canvas.section"] }
        : vaults.find(v => normalizePath(v.path) === normalizePath(tab.vaultPath));
      if (tab.kind === "canvas" && excludeCanvas && normalizePath(tab.path) === normalizePath(excludeCanvas)) return;
      if (!root || (vaultPath && normalizePath(vaultPath) !== normalizePath(tab.vaultPath))) return;
      const relative = toRelativePath(tab.path, root.path);
      const collection = filter === "note" ? membership.get(tab.vaultPath)?.get(normalizePath(relative)) : undefined;
      const source = collection ? root.name + " / " + collection : root.name;
      add(tab.kind, tab.id, tab.title, snippet ? source + " · " + snippet : source + " / " + relative, fileTarget(tab), snippet ? t["global.body"] : undefined, score);
    };
    if (composing || (raw && !query)) return [];
    if (uri) return [];
    if (filter === "media") {
      for (const [key, item] of mediaByKey) add("media", key, item.title, "", navigate(item.ref), undefined, 0);
    }
    if (!raw && !commands && filter !== "media") {
      for (const key of recentRecords) {
        const item = catalog.get(key);
        if (item) add(item.ref.kind, key, item.title, item.detail ?? "",
          navigate(item.ref), item.ref.kind === "season" ? objectKindLabel(t, item.ref.kind) : undefined, 0);
      }
      for (const tab of recent) {
        if (tab.kind === "growth") {
          const item = actions.recentRecord(tab);
          if (item) add(item.ref.kind, objectKey(item.ref), item.title, "", navigate(item.ref), objectKindLabel(t, item.ref.kind), 0);
        } else if (tab.kind === "pdf") {
          const doc = pdf.documents.find(d => normalizePath(d.repoPath) === normalizePath(tab.repoPath)
            && normalizePath(d.relPath) === normalizePath(tab.relPath));
          if (doc) add("pdf", tab.id, doc.title, doc.relPath, fileTarget(tab), undefined, 0);
        } else if (tab.kind !== "system" && files?.has(normalizePath(tab.path))) file(tab, 0);
      }
    }
    if (browseFiles) {
      if (wantsNotes) for (const tab of browse ?? []) file(tab, 2);
      if (!filter || filter === "canvas") for (const item of canvas.files.slice(0, browseLimit)) {
        file(makeCanvasDoc(whiteboardsRoot, item.path, item.title), 2);
      }
      if (!filter || filter === "pdf") for (const doc of pdf.documents.slice(0, browseLimit)) {
        const tab = makePdfDoc(doc.repoPath, doc.relPath, doc.title);
        add("pdf", tab.id, tab.title, tab.relPath, fileTarget(tab), undefined, 2);
      }
    }
    if (query && !commands && filter !== "media") {
      for (const hit of [...(names?.hits ?? []), ...(bodies?.hits ?? [])]) {
        const make = hit.kind === "canvas" ? makeCanvasDoc : makeNoteDoc;
        file(make(hit.vaultPath, hit.path, hit.title), hit.score, hit.snippet);
      }
      if (!filter || filter === "pdf") for (const doc of pdf.documents) {
        add("pdf", "pdf:" + doc.id, doc.title, doc.relPath, navigate({ kind: "pdf", root: doc.repoPath, path: doc.path }));
      }
    }
    if (!filesOnly && (query || picker) && !commands && filter !== "media") {
      for (const { ref, title, detail, task, fields } of catalog.values()) {
        const label = ref.kind === "task"
          ? task?.completedAt ? t["growth.tasks.completed"] : task?.scheduledDate ?? undefined
          : objectKindLabel(t, ref.kind);
        const type = ref.kind;
        if (filter && filter !== type) continue;
        if (picker || !terms.length) {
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
      const key = !raw && hit.type !== "actions" && hit.type !== "media" && !picker ? "recent" : hit.type;
      const list = buckets.get(key) ?? [];
      list.push(hit);
      buckets.set(key, list);
    }
    return Array.from(buckets, ([key, list]) => {
      list.sort((a, b) => a.score - b.score);
      const count = key === "media" ? list.length : filter ? limit : key === "recent" ? 6 : groupPreview;
      return { key, total: list.length, rows: list.slice(0, count), more: list.length > count, capped: key !== "media" && list.length >= limit };
    }).sort((a, b) => a.rows[0].score - b.rows[0].score);
  }, [composing, raw, query, commands, filter, vaultPath, membership, terms, recent, recentRecords, files, names, bodies, actions, catalog, pdf.documents, vaults, openDoc, t, limit, uri, browseFiles, browseLimit, wantsNotes, browse, picker, filesOnly, options, excludeCanvas, canvas.files, mediaByKey]);

  const rows = groups.flatMap(group => group.rows);
  const columns = filter === "media" ? media.columns : 1;
  const { positions, current, activeId, onKeyDown, reset, selectKey } = useSearchNavigation(
    rows, prefix, options, filter, choose, activate, columns,
  );
  const resultIndex = current ? positions.get(current.key) ?? 0 : 0;
  const pageStart = mediaPage ? (mediaPage.page - 1) * mediaPage.limit : 0;
  const currentMonth = mediaRows?.[resultIndex]?.captured?.slice(0, 7) ?? "unknown";
  useLayoutEffect(() => {
    if (mediaPage && !switching) media.remember(pageStart + resultIndex);
  }, [resultIndex, pageStart, mediaPage, switching]);
  useLayoutEffect(() => {
    if (!mediaPage) return;
    const item = mediaPage.rows[media.index ?? 0];
    selectKey(item ? objectKey(item.ref) : "");
    document.getElementById(listId)?.scrollTo(0, 0);
  }, [listId, mediaPage, media.index, selectKey]);

  function seekMedia(offset: number) {
    if (switching || !mediaPage || offset < 0 || offset >= mediaPage.total) return;
    const item = mediaPage.rows[offset - pageStart];
    if (item) selectKey(objectKey(item.ref));
    else media.seek(offset);
    input.current?.focus();
  }
  function turnPage(page: number) {
    if (mediaPage) seekMedia((page - 1) * mediaPage.limit);
  }
  function drag(row: Result) {
    if (picker || !row.target) return;
    const target = row.target;
    return (event: React.DragEvent<HTMLDivElement>) => {
      startObjectDrag(event.dataTransfer, target, row.title);
      requestAnimationFrame(close);
    };
  }
  function rowMenu(row: Result) {
    const { target } = row;
    if (picker || !target) return undefined;
    return () => actions.menu(target, other => void activate(row, other), undefined, close);
  }
  function choose(next: Category | null) {
    if (commands && next !== "actions") setValue(raw);
    setScope(next);
    reset();
    input.current?.focus();
  }
  function openSelection(target: ObjectTarget | string, other = false) {
    const request = ++revision.current;
    return actions.openTarget(target, other, () => {
      if (request !== revision.current) return false;
      close();
      return true;
    });
  }
  async function activate(row: Result, other = false) {
    if (!active || switching) return;
    if (row.action) { close(); row.action(); return; }
    const target = row.target;
    if (!target) return;
    if (!onReference) return openSelection(target, other);
    const current = ++revision.current;
    const link = await actions.link(target);
    if (link && current === revision.current) onReference(link, row.title);
  }
  const parsed = parseObjectUri(uri);
  const canFollow = !!parsed && !commands && options.includes(parsed.kind) && (!filter || filter === parsed.kind);
  async function submitLink() {
    if (!active) return;
    if (!parsed || !canFollow) return actions.report(null);
    if (onReference) {
      const current = ++revision.current;
      const entry = await actions.lookup(uri);
      if (current !== revision.current) return;
      if (excludeCanvas && entry?.hint && normalizePath(entry.hint.path) === normalizePath(excludeCanvas)) return actions.report(null);
      const title = entry?.title;
      if (title) onReference(uri, title);
      return;
    }
    return openSelection(uri);
  }
  const scopeLabel = filter ? categoryLabel(filter) : t["global.allTypes"];
  const placeholder = picker ? t["insert.search"] : filter
    ? t["global.searchType"].replace("{type}", scopeLabel) : t["global.placeholder"];
  const typeGroups = categories.map(group => ({
    label: t[group.label],
    options: group.kinds.map(value => {
      const Icon = value === "actions" ? Command : objectKindIcon(value);
      return { value, label: categoryLabel(value), icon: <Icon size={16} /> };
    }),
  }));
  const compactTypes = compact && (
    <SelectButton variant="pill" className={picker ? "w-36 shrink-0" : "w-36 min-w-0"} keyboard
      groups={typeGroups} emptyLabel={t["global.allTypes"]} value={filter ?? ""}
      onChange={value => choose(options.find(kind => kind === value) ?? null)} />
  );
  const searchInput = (
    <SearchInput ref={input} wrapperClassName="min-w-0 flex-1" autoFocus={picker} value={value} maxLength={256} placeholder={placeholder}
      aria-label={placeholder} role="combobox" aria-expanded={true} aria-controls={listId}
      aria-activedescendant={activeId}
      onPointerDown={filter === "media" ? reset : undefined}
      onChange={text => { setValue(text); reset(); }}
      onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
      onKeyDown={event => {
        if (composing || event.nativeEvent.isComposing) return;
        if (mediaPage && mediaPage.pages > 1 && (event.key === "PageDown" || event.key === "PageUp") &&
          !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
          event.preventDefault();
          turnPage(mediaPage.page + (event.key === "PageDown" ? 1 : -1));
        } else if (event.key === "Enter" && uri) {
          event.preventDefault();
          void submitLink();
        } else onKeyDown(event);
      }} />
  );
  return (
    <div ref={measure} className={`flex flex-col gap-3 ${picker ? "" : receiver.panel}`}>
      {picker ? (
        <div className="flex items-center gap-2">{compactTypes}{searchInput}</div>
      ) : (
        <div className="flex gap-4">
          {!compact && <TuningDial stop={filter ? options.indexOf(filter) + 1 : 0} intervals={options.length} />}
          <div className={receiver.readout}>
            {searchInput}
            <div className={`${receiver.signal} flex items-center gap-3 text-caption text-secondary`}
              data-state={waiting || switching ? "tuning" : current || canFollow ? "ready" : "idle"}>
              {compact ? compactTypes : <span className="truncate font-medium">{scopeLabel}</span>}
              <svg aria-hidden viewBox="0 0 360 20" preserveAspectRatio="none" fill="none" stroke="currentColor">
                <path vectorEffect="non-scaling-stroke" d="M0 10h86l5-2 5 4 6-2h19l6-3 5 6 6-3h15l5-4 4 8 5-11 5 14 5-16 6 18 5-15 5 12 5-10 5 7 4-3h19l6-3 5 6 6-3h15l7-2 5 4 6-2h84" />
              </svg>
              {/* Only the media grid can navigate past the visible groups. */}
              {current && <ResultCounter position={pageStart + resultIndex + 1} count={mediaPage?.total ?? rows.length} />}
            </div>
          </div>
        </div>
      )}
      {/* Reserve space for the insert dialog's wrapping footer on short screens.
          Shrink the result area before the modal starts scrolling over the pager. */}
      <div className={`flex gap-4 ${picker ? "min-h-[min(50vh,440px,calc(100vh-310px))] max-h-[calc(100vh-310px)]" : receiver.console}`}>
        {!compact && (
          <nav aria-label={t["global.allTypes"]} className="w-36 shrink-0 overflow-y-auto">
            <SidebarNavigation className={picker ? "grid gap-3" : receiver.stations}>
              <NavItem ref={filter === null ? activeType : undefined} active={filter === null}
                leading={<LayoutGrid size={16} />} label={t["growth.activity.all"]}
                onClick={() => choose(null)} />
              {typeGroups.map(group => (
                <div key={group.label} role="group" aria-label={group.label} className="grid min-w-0 gap-1">
                  <SidebarSectionHeading label={group.label} />
                  {group.options.map(({ value, label, icon }) => (
                    <NavItem key={value} ref={filter === value ? activeType : undefined} active={filter === value}
                      leading={icon} label={label} onClick={() => choose(value)} />
                  ))}
                </div>
              ))}
            </SidebarNavigation>
          </nav>
        )}
        <div className={`flex min-w-0 flex-1 flex-col gap-3 [contain:size] ${picker ? "" : `${desk.stock} ${receiver.roll}`}`}>
          {filter === "note" && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SelectButton variant="pill" className="min-w-44 max-w-56" value={vault} emptyLabel={t["global.allVaults"]}
                options={vaults.map(v => ({ value: v.path, label: v.name, title: v.path }))}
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
          {picker && filter === "media" && <div className="flex h-4 shrink-0 items-center gap-2 px-1 text-caption text-muted">
            {categoryLabel("media")}<span className="tabular-nums">{mediaPage?.total}</span>
          </div>}
          <div ref={measureResults} id={listId} role="listbox" aria-label={t["global.title"]} aria-busy={waiting || switching} inert={switching}
            className={`min-h-0 flex-1 space-y-3 ${mediaRows?.length ? "overflow-hidden" : "overflow-y-auto"}`}>
            {groups.map(({ key, rows: items, more, capped, total }) => (
              <div key={key} role="group" aria-label={categoryLabel(key)} className={key === "media" ? "h-full" : picker ? undefined : receiver.hits}>
                {key !== "media" && <div className="flex min-h-7 items-center justify-between px-2 pb-1 text-caption text-tertiary">
                  <span className="flex items-baseline gap-2">
                    <span className="font-semibold tracking-[.05em] [font-family:var(--font-display)]">{categoryLabel(key)}</span>
                    {raw && <span className="tabular-nums">{Math.min(total, limit)}{capped && "+"}</span>}
                  </span>
                  {more && !filter && key !== "recent" &&
                    <Button variant="ghost" size="xs" onClick={() => choose(key)}>{t["global.more"]}</Button>}
                </div>}
                {key === "media" && mediaRows ? (
                  <MediaPickerGrid items={items.map(row => mediaByKey.get(row.key)!)} columns={columns} lines={media.lines} prefix={prefix} activeId={activeId}
                    onSelect={index => activate(items[index])} menu={index => rowMenu(items[index])?.()}
                    drag={index => drag(items[index])} />
                ) : items.map(row => {
                  const Icon = row.type === "actions" ? (row.key === "today" ? GROWTH_VIEW_META.today.icon : Command) : objectKindIcon(row.type);
                  const active = row.key === current?.key;
                  return (
                    <SearchResultRow key={row.key} id={prefix + positions.get(row.key)}
                      icon={Icon} title={row.title} detail={row.detail} terms={terms} active={active}
                      menuItems={rowMenu(row)} onDragStart={drag(row)}
                      onSelect={() => activate(row)} label={row.label ?? (key === "recent" ? categoryLabel(row.type) : undefined)}
                    />
                  );
                })}
                {filter && capped && <div className="text-caption text-muted">{t["global.partial"]}</div>}
              </div>
            ))}
            {waiting && !rows.length && <SkeletonRows />}
            {waiting && !!rows.length && <div className="flex justify-center py-3"><Spinner /></div>}
            {!waiting && !rows.length && <EmptyState size={picker ? "card" : "module"} fill={!picker}
              icon={picker ? <Search size={20} /> : <RadioTower size={32} strokeWidth={1.3} className="text-[var(--accent-text)]" />}
              text={canFollow ? (picker ? t["object.select"] : t["object.enter"]) : filter === "media" && !uri
                ? t["gallery.searchEmpty"] : raw || picker ? t["global.empty"] : t["global.noRecent"]} />}
          </div>
          {filter === "media" && <div className="flex min-h-10 shrink-0 items-center gap-1 p-1 text-caption tabular-nums text-secondary">
            {mediaPage && <>
              <PageControls page={mediaPage.page} pages={mediaPage.pages} disabled={switching} onChange={turnPage} />
              <span className="flex-1" />
              {mediaPage.months.length > 0 && (mediaPage.months.length > 1 || mediaPage.pages > 1) &&
                <MonthJump months={mediaPage.months} current={currentMonth} label={monthLabel}
                  compact={resultsWidth < 310} jump={month => seekMedia(monthOffset(mediaPage.months, month))} />}
            </>}
          </div>}
        </div>
      </div>
    </div>
  );
}
