import { libraryId, whiteboardsRoot } from "../lib/api";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Command, Search } from "lucide-react";
import { GROWTH_VIEW_META } from "../lib/growthViewMeta";
import { useT } from "../i18n";
import { useSettings } from "../lib/settings";
import { SETTINGS_CATEGORIES, SETTINGS_LABELS, searchSettings } from "../lib/settingsNavigation";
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
import { useElementSize } from "./useElementSize";
import SearchReceiver, { RECEIVER_WIDTH, ReceiverEmpty, ReceiverKeys } from "./SearchReceiver";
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
import receiver from "./SearchReceiver.module.css";

type Category = ObjectKind | "actions";
const fileGroups = [{ label: "global.library", kinds: ["note", "canvas", "pdf", "media"] }] as const;
const objectGroups = [...fileGroups,
  { label: "nav.growth", kinds: ["capability", "challenge", "artifact", "season", "task"] },
] as const;
const searchGroups = [...objectGroups, { label: "global.system", kinds: ["actions"] }] as const;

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
  title: string;
  active?: boolean;
  input: RefObject<HTMLInputElement | null>;
  close: () => void;
  excludeCanvas?: string;
  filesOnly?: boolean;
  onReference?: (uri: string, title: string) => void;
}

type ModalProps = Omit<PickerProps, "input" | "active"> & { open: boolean; confirmLabel?: string };

export function ObjectPickerModal({ open, confirmLabel, ...picker }: ModalProps) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const enterLabel = picker.onReference ? confirmLabel ?? t["insert.confirm"] : t["global.keyOpen"];
  return (
    <Modal open={open} onClose={picker.close} title={picker.title} icon={Search} size="lg"
      width={RECEIVER_WIDTH} initialFocusRef={input}
      footer={<ReceiverKeys confirmLabel={enterLabel} commands={!picker.onReference} />}>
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

function PickerPanel({ active = true, title, input, close, excludeCanvas, filesOnly, onReference }: PickerProps) {
  const picker = !!onReference;
  const listId = useId();
  const prefix = listId + "-hit-";
  const categories = filesOnly ? fileGroups : picker ? objectGroups : searchGroups;
  const options = useMemo(() => categories.flatMap<Category>(group => group.kinds), [categories]);
  const [measureResults, { width: resultsWidth, height: resultsHeight }] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const monthLabel = useGalleryMonthLabel();
  const actions = useObjectActions();
  const { catalog, recentRecords } = actions;
  const { t } = useT();
  const { state, openDoc } = useWorkspace();
  const { pdf, vaults, canvas } = actions.files;
  const { values: { search_result_limit: limit, search_group_preview, search_show_recent } } = useSettings();
  const groupPreview = picker ? 4 : search_group_preview;
  const showRecent = picker || search_show_recent;
  const [value, setValue] = useState("");
  const [composing, setComposing] = useState(false);
  const [scope, setScope] = useState<Category | null>(null);
  const { raw, query, bodyQuery, commands } = useSearchInput(value, composing, !picker);
  const filter = commands ? "actions" : scope;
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
    if (!showRecent) return [];
    const tabs = new Map(state.tabs.map(tab => [tab.id, tab]));
    return [...state.recent.map(id => tabs.get(id)), ...state.closed.map(entry => entry.tab)]
      .filter((tab): tab is WorkspaceTab => !!tab && tab.kind !== "system" && !(tab.kind === "note" && tab.origin === "diary"))
      .slice(0, 12);
  }, [showRecent, state.recent, state.tabs, state.closed]);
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
    if (showRecent && !raw && !commands && filter !== "media") {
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
      if (commands) {
        for (const { key, title, detail, target, score } of searchSettings(query, t)) {
          add("actions", "preference:" + key, title, detail,
            () => openDoc({ ...makeSystemTab("settings"), settingsTarget: target }), undefined, score);
        }
      }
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
  }, [showRecent, groupPreview, composing, raw, query, commands, filter, vaultPath, membership, terms, recent, recentRecords, files, names, bodies, actions, catalog, pdf.documents, vaults, openDoc, t, limit, uri, browseFiles, browseLimit, wantsNotes, browse, picker, filesOnly, options, excludeCanvas, canvas.files, mediaByKey]);

  const rows = groups.flatMap(group => group.rows);
  const columns = filter === "media" ? media.columns : 1;
  const { positions, index: resultIndex, current, activeId, onKeyDown, reset, selectKey } = useSearchNavigation(
    rows, prefix, options, filter, choose, activate, { columns },
  );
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
  const placeholder = picker ? t["insert.search"] : filter
    ? t["global.searchType"].replace("{type}", categoryLabel(filter)) : t["global.placeholder"];
  const typeGroups = categories.map(group => ({
    label: t[group.label],
    options: group.kinds.map(value => {
      const Icon = value === "actions" ? Command : objectKindIcon(value);
      return { value, label: categoryLabel(value), icon: <Icon size={16} /> };
    }),
  }));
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
    <SearchReceiver input={searchInput} allLabel={t["global.allTypes"]} groups={typeGroups} value={filter ?? ""}
      onChange={value => choose(options.find(kind => kind === value) ?? null)}
      state={waiting || switching ? "tuning" : current || canFollow ? "ready" : "idle"}
      position={pageStart + resultIndex + 1} count={mediaPage?.total ?? rows.length}>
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
      <div ref={measureResults} id={listId} role="listbox" aria-label={title} aria-busy={waiting || switching} inert={switching}
        className={`min-h-0 flex-1 space-y-3 ${mediaRows?.length ? "overflow-hidden" : "overflow-y-auto"}`}>
        {groups.map(({ key, rows: items, more, capped, total }) => (
          <div key={key} role="group" aria-label={categoryLabel(key)} className={key === "media" ? "h-full" : receiver.hits}>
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
        {!waiting && !rows.length && <ReceiverEmpty text={
          canFollow ? (picker ? t["object.select"] : t["object.enter"]) :
          filter === "media" && !uri ? t["gallery.searchEmpty"] : raw || picker ? t["global.empty"] : t["global.noRecent"]
        } />}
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
    </SearchReceiver>
  );
}
