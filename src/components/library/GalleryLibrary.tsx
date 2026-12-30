import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LibraryIconSelect, LibraryViewControls, useLayoutPreference } from "./LibraryViewControls";
import LibraryScale from "./LibraryScale";
import { GALLERY_SORT_DIRECTION, groups, readOrder, sorts } from "./galleryLayout";
import { Copy, Download, Play, Calendar, CalendarDays, CalendarRange, Eye,
  Rows3,
  Images, Star, StarOff, Trash2 } from "lucide-react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { collectionBatchActions, collectionMenuItems } from "../../lib/collectionMenu";
import { menuIcon, renameMenuItem } from "../../lib/objectLinks";
import { invalidResourceName, mediaStem, propertyErrorKey } from "../../lib/resourceName";
import RenameModal from "../RenameModal";
import PageControls from "../PageControls";
import { menuGroups } from "../../lib/menuGroups";
import { useDebouncedValue } from "../../lib/useDebouncedValue";
import { useMultiSelect } from "../../lib/useMultiSelect";
import { useGalleryMaintenance } from "../../lib/useGalleryMaintenance";
import { useObjectActions } from "../../lib/useObjectActions";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makeSystemTab } from "../../lib/workspace/types";
import type { GalleryTile, GalleryChange, GalleryFilter, GalleryQuery, GallerySort, GalleryTimeline } from "../../shared/models";
import BatchActionBar, { type BatchAction } from "../BatchActionBar";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import EmptyState from "../EmptyState";
import DataIssueIndicator from "../DataIssueIndicator";

import GalleryConnectionActions from "../GalleryConnectionActions";
import MonthJump from "../MonthJump";
import { monthOffset, useGalleryMonthLabel } from "../../lib/galleryMonths";
import { MenuRows, type MenuItem } from "../MenuRows";
import { ImportTaskButton, libraryFileDrop, ImportMenu, useImportItems, useMenuAnchor } from "./LibraryImport";
import { ToolbarCreateButton, ToolbarGroup, ToolbarSortMenu } from "../ToolbarControls";
import SelectButton from "../SelectButton";
import SelectModeButton from "../SelectModeButton";
import SegmentedToggle from "../SegmentedToggle";
import { SkeletonRows } from "../Skeleton";
import Spinner from "../Spinner";
import { useToolbarContribution } from "../toolbar/ToolbarProvider";
import { useElementSize } from "../useElementSize";
import { GalleryGrid } from "./GalleryGrid";
import { GalleryViewer } from "../GalleryViewer";
import { useLibraryData } from "./LibraryDataProvider";
import { useLibraryEntrance } from "./useLibraryEntrance";
import LibraryTitle from "./LibraryTitle";
import room from "./LibraryRoom.module.css";

const initial: GalleryQuery = { filter: "all", starredOnly: false, category: "", month: "", page: 1 };

export default function GalleryLibrary() {
  const { t } = useT();
  const { openDoc } = useWorkspace();
  const { locateMedia, setLocateMedia } = useObjectActions();
  const { gallery } = useLibraryData();
  const { state, session, galleryId, loaded, selectCollection } = gallery;
  const [requested, setRequested] = useState<string>();
  useEffect(() => {
    if (!loaded || !locateMedia) return;
    if (locateMedia.galleryId === galleryId) {
      selectCollection(null);
      setRequested(locateMedia.assetId);
    }
    setLocateMedia(null);
  }, [locateMedia, setLocateMedia, loaded, galleryId, selectCollection]);
  const manage = useCallback(() => openDoc({ ...makeSystemTab("settings"),
    settingsTarget: { category: "vaults", anchor: "settings-gallery" } }), [openDoc]);

  if (!state) return <GalleryLoading />;
  if (!session || !galleryId) {
    const offline = !!state.registration;
    const broken = state.issue === "registration";
    return <div className="flex h-full min-w-0 flex-1 flex-col"><EmptyState size="module" fill icon={offline ? <DataIssueIndicator reason={broken ? "invalid" : "offline"} iconOnly size={32} /> : <Images size={32} className="text-faint" />}
      title={offline ? t["gallery.unavailable"] : t["gallery.library"]}
      description={<>
        {state.registration && <span className="mb-1 block select-text break-all">{state.registration.root}</span>}
        {state.issue ? t[`gallery.${state.issue}`] : t["gallery.intro"]}
      </>}
      actions={<>
        {!broken && <GalleryConnectionActions connection={gallery.connection} mode={offline ? "offline" : "new"} />}
        {(offline || broken) && <Button variant="ghost" disabled={!!gallery.connection.pending} onClick={manage}>{t["settings.open"]}</Button>}
      </>} /></div>;
  }
  if (gallery.failure) return <EmptyState size="module" fill icon={<DataIssueIndicator reason="unreadable" iconOnly size={32} />}
    title={t["gallery.loadFailedTitle"]} description={t["gallery.operationFailed"]}
    cta={{ label: t["gallery.retry"], onClick: gallery.retry }} />;
  if (!loaded || locateMedia) return <GalleryLoading />;
  return <Browser key={session} session={session} galleryId={galleryId}
    requested={requested} onLocated={setRequested} manage={manage} />;
}

function GalleryLoading() {
  return <SkeletonRows count={5} className="mx-auto w-full max-w-screen-2xl px-[var(--gutter)] pt-6" />;
}

const groupIcons = { none: Rows3, year: Calendar, month: CalendarRange, day: CalendarDays };


function SortMenu({ query, sortBy, direction }: {
  query: GalleryQuery; sortBy: (value: GallerySort) => void; direction: (ascending: boolean) => void;
}) {
  const { t } = useT();
  const title = t[query.group === "none" ? "gallery.layout.sort" : "gallery.layout.within"];
  const labels = { name: t["gallery.name"], captured: t["gallery.date"], imported: t["gallery.importedAt"],
    pixels: t["gallery.layout.pixels"], bytes: t["gallery.layout.bytes"] };
  return <ToolbarSortMenu title={title} value={query.sort ?? "captured"} ascending={!!query.ascending}
    options={sorts.map(value => ({ value, label: labels[value] }))} onSort={sortBy} onDirection={direction} />;
}

function Browser({ session, galleryId, requested, onLocated, manage }: {
  session: string; galleryId: string; requested?: string; onLocated: (id: undefined) => void; manage: () => void;
}) {
  const { gallery } = useLibraryData();
  const { selected, selectCollection, mutate } = gallery;
  const revision = [gallery.state?.importRevision, gallery.state?.healthRevision, gallery.revision].join(":");
  const category = selected?.id ?? "";
  const objects = useObjectActions();
  const notify = useToast();
  const layoutPrefix = `gallery:layout:${galleryId}:`;
  const initialQuery = useMemo(() => ({ ...initial, category, ...readOrder(layoutPrefix + category) }), [category, layoutPrefix]);
  const [gridWidth, setGridWidth] = useState(0);
  const { imports: { task, media } } = useLibraryData();
  const importItems = useImportItems();
  const { blocked, present } = task;
  const verifying = task.phase === "verifying";
  const inBackground = task.mode === "background";
  const locate = useRef(requested);
  const { t, lang } = useT();
  const [view, setView] = useState("");
  const [data, setData] = useState<GalleryTimeline>();
  const [visibleMonth, setVisibleMonth] = useState("");
  const [destination, setDestination] = useState<{ month: string }>();
  const [loadedQuery, setQuery] = useState(initialQuery);
  const [search, setSearch] = useState("");
  const term = useDebouncedValue(search.trim());
  const switching = loadedQuery.category !== initialQuery.category;
  const query = switching ? initialQuery : loadedQuery;
  // Keep the retained page in its own layout until the requested timeline arrives.
  const displayedCategory = data ? loadedQuery.category : category;
  const prefKey = layoutPrefix + displayedCategory;
  const preference = useLayoutPreference(prefKey);
  const { mode, display } = preference;
  useEffect(() => {
    if (switching || !data) return;
    const { sort, group, ascending } = loadedQuery;
    localStorage.setItem(prefKey + ":order", JSON.stringify({ sort, group, ascending }));
  }, [prefKey, loadedQuery, switching, data]);
  const count = switching || !data ? selected?.count ?? gallery.total : data.total;
  const [error, setError] = useState(false);
  const [index, setIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [trash, setTrash] = useState<string[]>([]);
  const [rename, setRename] = useState<GalleryTile>();
  const [measure, size] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const bind = useLibraryEntrance(!!data && !!view && !switching,
    category, gallery.collections.findIndex(item => item.id === category), measure);
  const narrow = size.width < 760;
  const scroll = useRef<HTMLDivElement>(null);
  const sequence = useRef(0);
  const keys = useMemo(() => switching ? [] : data?.assets.map(item => item.id) ?? [], [data, switching]);
  const selection = useMultiSelect({ keys, scopeKey: JSON.stringify([category, query.filter, query.starredOnly, query.month, search.trim(), query.page]), containerRef: scroll });
  const maintenance = useGalleryMaintenance(session, selection);

  const load = useCallback(async (next: GalleryQuery, open: number | null = null, locate?: string, month?: string) => {
    const seq = ++sequence.current;
    try {
      const { timeline } = await window.desktop.galleryMedia(session, locate
        ? { op: "locate", order: { sort: next.sort, group: next.group, ascending: next.ascending }, ref: { kind: "media", galleryId, assetId: locate } }
        : { op: "browse", query: next });
      if (!timeline || seq !== sequence.current) return;
      setData(timeline);
      setDestination(month ? { month } : undefined);
      setQuery({ ...next, page: timeline.page });
      const position = locate ? timeline.assets.findIndex(item => item.id === locate) : -1;
      setIndex(position >= 0 ? (timeline.page - 1) * timeline.limit + position : open);
      setError(false);
    } catch {
      if (seq === sequence.current) { setIndex(null); setError(true); }
    }
  }, [session, galleryId]);

  useEffect(() => {
    let alive = true;
    let token = "";
    const release = () => {
      if (token) void window.desktop.galleryMedia(session, { op: "leave", view: token }).catch(() => {});
    };
    void window.desktop.galleryMedia(session, { op: "view" }).then(result => {
      token = result.view ?? "";
      if (!alive) return release();
      setView(token);
    }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; sequence.current++; release(); };
  }, [session]);

  const shownRevision = useRef(revision);
  // A view grant belongs to the session. Only the query and grid are collection-scoped.
  useLayoutEffect(() => {
    if (!view) return;
    setSearch("");
    const target = locate.current;
    locate.current = undefined;
    if (target) onLocated(undefined);
    setIndex(null);
    setError(false);
    void load(initialQuery, null, target);
    return () => { sequence.current++; };
  }, [view, initialQuery, load, onLocated]);

  useEffect(() => {
    if (!view || switching || busy || selection.count > 0 || index !== null || shownRevision.current === revision) return;
    shownRevision.current = revision;
    void load(query);
  }, [view, switching, revision, busy, selection.count, index, query, load]);

  useEffect(() => {
    if (!view || switching || term !== search.trim() || term === (query.search ?? "")) return;
    void load({ ...query, search: term, page: 1 });
  }, [view, switching, term, search, query, load]);

  const update = useCallback(async (ids: string[], change: GalleryChange) => {
    if (busy) return;
    setBusy(true);
    try {
      if (await mutate({ op: "batch", ids, change })) selection.clear();
    } finally { setBusy(false); }
  }, [busy, selection.clear, mutate]);

  const filters = useMemo(() => (["all", "image", "playable"] as const)
    .map(value => ({ value, label: t[`gallery.${value}`] })), [t]);
  const monthLabel = useGalleryMonthLabel();
  const months = useMemo(() => data?.months ?? [], [data]);
  const reorder = useCallback((patch: Partial<GalleryQuery>) => void load({ ...query, ...patch, page: selection.active ? query.page : 1 }), [load, query, selection.active]);
  const sortBy = useCallback((sort: GallerySort) => {
    if (sort === query.sort) return reorder({ ascending: !query.ascending });
    reorder({ sort, ascending: GALLERY_SORT_DIRECTION[sort] === "asc", group: sort === "captured" || sort === "imported" ? query.group : "none" });
  }, [query, reorder]);
  const changeSearch = useCallback((value: string) => {
    const next = value.slice(0, 512);
    setSearch(next);
    // Clearing the box should return to the full list without waiting for debounce.
    if (!next.trim() && query.search) void load({ ...query, search: "", page: 1 });
  }, [load, query]);
  const group = query.group ?? "month";
  const toolbar = useMemo(() => {
    const filter = (value: GalleryFilter) => void load({ ...query, filter: value, page: 1 });
    return {
      title: <LibraryTitle kind="gallery" title={selected?.name ?? t["gallery.allMedia"]} count={count}
        parent={selected ? { label: t["gallery.library"], onClick: () => selectCollection(null) } : undefined} />,
      search: selected ? undefined : { id: "gallery", value: search, onChange: changeSearch,
        placeholder: t["gallery.searchPlaceholder"] },
      controls: <ToolbarGroup inert={switching}>
        <SortMenu query={query} sortBy={sortBy} direction={ascending => reorder({ ascending })} />
        <LibraryIconSelect label={t["gallery.layout.group"]} value={group}
          options={groups.map(value => ({ value, label: t[`gallery.layout.${value}`], icon: groupIcons[value] }))}
          onChange={value => reorder({ group: value as GalleryQuery["group"] })} />
        <LibraryViewControls inCollection={!!displayedCategory} preference={preference}
          starredOnly={query.starredOnly} onStarredOnly={() => void load({ ...query, starredOnly: !query.starredOnly, page: 1 })} />
      </ToolbarGroup>,
      actions: <ToolbarGroup>
        <SelectModeButton active={selection.active} onToggle={selection.active ? selection.exit : selection.enter} disabled={switching || (!selection.active && !count)} />
      </ToolbarGroup>,
      trailing: <>
        {narrow
          ? <SelectButton className={lang === "zh" ? "w-24" : "w-36"} variant="pill" options={filters} value={query.filter} onChange={value => filter(value as GalleryFilter)} />
          : <SegmentedToggle options={filters} value={query.filter} onChange={filter} />}
        {verifying ? <Button size="xs" variant="soft" onClick={manage}><Spinner />{t["gallery.phase.verifying"]}</Button>
          : inBackground ? <ImportTaskButton running={blocked} present={() => present()} />
          : <ToolbarCreateButton label={t["gallery.importMedia"]} disabled={blocked}
              menu={importItems(mode => media(mode, selected ?? undefined))} />}
      </>,
    };
  }, [search, inBackground, present, blocked, media, importItems, count, filters, load, selected, selectCollection, narrow, query, selection.active, selection.enter, selection.exit, t,
    switching, displayedCategory, sortBy, reorder, group, preference, verifying, manage, changeSearch]);
  useToolbarContribution("module:library", toolbar);
  const targets = useMemo(() => gallery.collections.filter(item => item.id !== displayedCategory), [gallery.collections, displayedCategory]);

  if (error && (!data || switching)) return <EmptyState size="module" fill icon={<DataIssueIndicator reason="unreadable" iconOnly size={32} />}
    title={t["gallery.loadFailedTitle"]} description={t["gallery.operationFailed"]}
    cta={{ label: t[view ? "gallery.retry" : "settings.open"], onClick: view ? () => void load(initialQuery) : manage }} />;
  if (!data || !view) return <GalleryLoading />;
  const { pages, page, limit, total } = data;
  const displayedGroup = loadedQuery.group ?? "month";
  const searching = !!loadedQuery.search;
  const filtered = searching || loadedQuery.month !== "" || loadedQuery.filter !== "all" || loadedQuery.starredOnly;
  const clearSearch = () => { setSearch(""); void load({ ...query, search: "", page: 1 }); };
  const changePage = (page: number) => void load({ ...query, page });
  const canJump = months.length > 0 && (months.length > 1 || pages > 1)
    && (displayedGroup === "month" || displayedGroup === "day" || (loadedQuery.sort ?? "captured") === "captured");
  const showPageControls = pages > 1 || canJump;
  const stackedControls = !selection.active && showPageControls && size.width < 480;
  const jumpMonth = (month: string) => {
    const before = monthOffset(months, month, query.ascending);
    const target = Math.floor(before / limit) + 1;
    if (target !== page) void load({ ...query, page: target }, null, undefined, month);
    else {
      sequence.current++;
      setDestination({ month });
    }
  };
  const jump = (position: number) => {
    const next = (position + total) % total;
    const targetPage = Math.floor(next / limit) + 1;
    if (targetPage === page) {
      sequence.current++;
      setIndex(next);
    }
    else void load({ ...query, page: targetPage }, next);
  };
  const batch = (change: GalleryChange) => void update([...selection.selected], change);
  const picked = data.assets.filter(item => selection.isSelected(item.id));
  const actions: BatchAction[] = [
    ...collectionBatchActions(t, targets, item => batch({ kind: "move", category: item.id }),
      data.assets.some(item => item.collection && selection.selected.has(item.id))
        ? () => batch({ kind: "move", category: "" }) : undefined),
    { key: "star", label: t["gallery.star"], icon: Star, onClick: () => batch({ kind: "star", value: true }) },
    { key: "unstar", icon: StarOff, label: t["gallery.unstar"], onClick: () => batch({ kind: "star", value: false }) },
  ];
  if (picked.some(item => item.issue)) {
    actions.push(...maintenance.actions(picked.map(item => item.id), picked.every(item => item.issue === "missing")));
  } else actions.push({ key: "trash", icon: Trash2, label: t["menu.moveToTrash"], variant: "ghost-danger",
    onClick: () => setTrash([...selection.selected]) });
  const offset = (page - 1) * limit;
  const current = index === null ? undefined : data.assets[index - offset];
  const findNext = async (from: number) => {
    const next = data.assets.findIndex((item, i) => offset + i > from && item.kind !== "image");
    if (next >= 0) return offset + next;
    if (page >= data.pages) return;
    if (query.filter === "playable") return offset + limit;
    return (await window.desktop.galleryMedia(session, { op: "nextPlayable", query })).nextIndex;
  };
  const closeViewer = () => { sequence.current++; setIndex(null); };
  function menu(item: GalleryTile, i?: number) {
    const close = i === undefined ? closeViewer : undefined;
    const target = { ref: { kind: "media" as const, galleryId, assetId: item.id } };
    const links = objects.menuSections(target, undefined, undefined, close).links;
    const action = (change: GalleryChange) => {
      close?.();
      void update([item.id], change);
    };
    const exportItem = (op: "copyImage" | "saveOriginal") => {
      void window.desktop.galleryMedia(session, { op, view, id: item.id }).catch(() =>
        notify(t[op === "saveOriginal" ? "media.saveHint" : "gallery.operationFailed"], "error"));
    };
    const navigation: MenuItem[] = i === undefined ? [] : [
      { label: t["gallery.view"], icon: menuIcon(item.kind !== "image" ? Play : Eye), onClick: () => jump(offset + i) },
    ];
    const common: MenuItem[] = [];
    if (i === undefined) {
      if (item.kind === "image") common.push({ label: t["media.copyImage"], icon: menuIcon(Copy), onClick: () => exportItem("copyImage") });
      common.push({ label: t["media.saveAs"], icon: menuIcon(Download), onClick: () => exportItem("saveOriginal") });
    }
    common.push({
      label: t[item.starred ? "gallery.unstar" : "gallery.star"],
      icon: menuIcon(item.starred ? StarOff : Star),
      onClick: () => action({ kind: "star", value: !item.starred }),
    });
    if (!item.issue) common.push(renameMenuItem(t, () => { close?.(); setRename(item); }));
    const membership = collectionMenuItems(t, {
      collections: targets, owners: item.collection ? [{ id: item.collection }] : [],
      move: category => action({ kind: "move", category }),
      remove: item.collection ? () => action({ kind: "move", category: "" }) : undefined,
    });
    if (item.issue) return maintenance.menu(item, links, close, [...common, ...membership]);
    return menuGroups(navigation, common, membership, links,
      [{ label: t["menu.moveToTrash"], icon: menuIcon(Trash2), danger: true, onClick: () => {
        close?.();
        setTrash([item.id]);
      } }]);
  }

  return <div ref={bind} data-library-list={mode === "list" && total > 0 ? "" : undefined} inert={switching} aria-busy={switching}
    className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden"
    {...libraryFileDrop(blocked || switching, files => media("drop", selected ?? undefined, files))}>

    <div inert={maintenance.busy} aria-busy={maintenance.busy} className="flex min-h-0 min-w-0 flex-1 flex-col pb-3">
      {maintenance.busy && <p role="status" className="text-center text-caption text-secondary">{t["gallery.maintaining"]}</p>}
      {!total ? <EmptyState size="module" fill title={selected?.name ?? t["gallery.allMedia"]}
        icon={<Images size={32} className="text-faint" />} description={searching ? t["global.empty"] : filtered ? t["gallery.noMatches"] : selected ? t["gallery.emptyCollection"] : t["gallery.emptyLibrary"]}
        cta={searching ? { label: t["library.clearSearch"], onClick: clearSearch }
          : filtered ? { label: t["gallery.clear"], onClick: () => { setSearch(""); void load({ ...initialQuery, sort: query.sort, group: query.group, ascending: query.ascending }); } }
          : undefined}
        actions={!filtered
          ? <ImportMenu label={t["gallery.importMedia"]} disabled={blocked} choose={mode => media(mode, selected ?? undefined)} /> : undefined} /> :
        <GalleryGrid query={loadedQuery} sortBy={sortBy} onWidth={setGridWidth} viewing={current?.id} mode={mode} display={display} group={displayedGroup}
          dragDisabled={!!search.trim() || loadedQuery.month !== "" || loadedQuery.filter !== "all" || loadedQuery.starredOnly}
          galleryId={galleryId} scroll={scroll} stackedControls={stackedControls} view={view} items={data.assets} itemKeys={keys} selection={selection}
          targets={targets} monthLabel={monthLabel} destination={destination} onMonth={setVisibleMonth}
          open={i => data.assets[i].issue
            ? void objects.openProperties({ ref: { kind: "media", galleryId, assetId: data.assets[i].id } })
            : jump(offset + i)} menu={menu} />}
    </div>
    {!selection.active && total > 0 && <>
      {showPageControls && <div data-glass-surface
        className={`${room.dial} absolute ${stackedControls ? "bottom-16" : "bottom-3"} left-4 z-10 flex items-center gap-1 rounded-control border border-line/60 bg-surface p-1 text-caption tabular-nums text-secondary shadow-popover`}>
        <PageControls page={page} pages={pages} onChange={changePage} />
        {canJump && <MonthJump months={months} current={visibleMonth || months[0].month} label={monthLabel}
          compact={size.width < 600} jump={jumpMonth} />}
      </div>}
      <LibraryScale key={prefKey + mode} width={gridWidth} mode={mode} display={display}
        commit={scale => preference.change({ scale })} />
    </>}
    {maintenance.dialogs}
    <BatchActionBar active={!switching && !maintenance.busy && selection.active} selectedCount={selection.count} actions={actions} selectAllLabel={pages > 1 ? t["batch.selectPage"] : undefined} onSelectAll={selection.selectAll}
      onDeselectAll={selection.allSelected ? selection.clear : undefined} onExit={selection.exit} />
    {rename && <RenameModal open initialValue={mediaStem(rename)} description={t["gallery.renameHint"]}
      onClose={() => setRename(undefined)} onSubmit={async name => {
        if (name === mediaStem(rename)) return true;
        try {
          const { asset } = await window.desktop.galleryMedia(session, { op: "asset", id: rename.id });
          if (!asset || asset.title !== rename.title) throw Error("RESOURCE_CONFLICT");
          if (asset.missing) throw Error("RESOURCE_BUSY");
          const ext = asset.filename.slice(asset.filename.lastIndexOf("."));
          if (invalidResourceName(name, ext)) throw Error("INVALID_NAME");
          await window.desktop.galleryMedia(session, { op: "edit", asset: { ...asset, title: name + ext } });
        } catch (error) {
          notify(t[propertyErrorKey(error)], "error");
          return false;
        }
        // The asset is already renamed; exiting selection is UI follow-up.
        selection.exit();
        return true;
      }} />}
    <ConfirmDialog open={trash.length > 0} confirmLabel={t["menu.moveToTrash"]}
      message={(trash.length === 1 ? t["vault.trashConfirm"].replace("{name}", () => data.assets.find(a => a.id === trash[0])?.title ?? "")
        : t["vault.batchDeleteConfirm"].replace("{count}", String(trash.length))) + " " + t["gallery.trashHint"]}
      onClose={() => setTrash([])} onConfirm={async () => {
        setBusy(true);
        try {
          const { completed = [], unresolved = [] } = await window.desktop.galleryMedia(session, { op: "trash", ids: trash });
          maintenance.finish(trash, completed, unresolved);
          if (completed.length) {
            notify(t["batch.deleted"].replace("{count}", String(completed.length)));
          }
          if (completed.length < trash.length)
            notify(t["gallery.trashFailed"].replace("{count}", String(trash.length - completed.length)), "error");
        } catch (error) {
          notify(t[String(error).includes("IMPORT_BUSY") ? "gallery.taskBusy" : "gallery.operationFailed"], "error");
        }
        finally { setBusy(false); }
      }} />
    {current && index !== null && <GalleryViewer media={{ session, view, item: current }} index={index} total={total} jump={jump}
      findNext={findNext} menuItems={menu(current)} close={closeViewer} />}
  </div>;
}
