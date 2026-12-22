import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LibraryIconSelect, LibraryViewControls, useLayoutPreference } from "./LibraryViewControls";
import LibraryScale from "./LibraryScale";
import { groups, readOrder, sorts } from "./galleryLayout";
import LibrarySortMenu from "./LibrarySortMenu";
import { Copy, Download, Play, Calendar, CalendarDays, CalendarRange, Eye,
  Rows3, ChevronLeft, ChevronRight,
  FolderOpen, Images, Star, StarOff, Unplug, Trash2, FileSearch } from "lucide-react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { collectionBatchActions, collectionMenuItems } from "../../lib/collectionMenu";
import { menuIcon, renameMenuItem } from "../../lib/objectLinks";
import { invalidResourceName, mediaStem, propertyErrorKey } from "../../lib/resourceName";
import RenameModal from "../RenameModal";
import { menuGroups } from "../../lib/menuGroups";
import { useDebouncedValue } from "../../lib/useDebouncedValue";
import { useMultiSelect } from "../../lib/useMultiSelect";
import { useObjectActions } from "../../lib/useObjectActions";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makeSystemTab } from "../../lib/workspace/types";
import type { GalleryTile, GalleryChange, GalleryFilter, GalleryQuery, GallerySort, GalleryTimeline } from "../../shared/models";
import BatchActionBar, { type BatchAction } from "../BatchActionBar";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import EmptyState from "../EmptyState";

import GalleryConnectionActions from "../GalleryConnectionActions";
import { DropdownMenu } from "../DropdownMenu";
import { MenuRows, type MenuItem } from "../MenuRows";
import { ImportTaskButton, libraryFileDrop, ImportMenu, useMenuAnchor } from "./LibraryImport";
import SelectButton from "../SelectButton";
import SelectModeButton from "../SelectModeButton";
import SegmentedToggle from "../SegmentedToggle";
import { SkeletonRows } from "../Skeleton";
import { ToolbarGroup } from "../ToolbarControls";
import { useToolbarContribution } from "../toolbar/ToolbarProvider";
import { useElementSize } from "../useElementSize";
import { GalleryGrid } from "./GalleryGrid";
import { GalleryViewer } from "../GalleryViewer";
import { useLibraryData } from "./LibraryDataProvider";
import LibraryTitle from "./LibraryTitle";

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

  if (!state) return <SkeletonRows count={5} />;
  if (!session || !galleryId) {
    const offline = !!state.registration;
    const broken = state.issue === "registration";
    return <div className="flex-1"><EmptyState size="module" fill icon={offline ? <Unplug /> : <Images />}
      title={offline ? t["gallery.unavailable"] : t["gallery.library"]}
      description={<>
        {state.registration && <span className="mb-1 block select-text break-all">{state.registration.root}</span>}
        {state.issue ? t[`gallery.${state.issue}`] : t["gallery.intro"]}
      </>}
      actions={<div className="flex flex-col items-center gap-2">
        {!broken && <GalleryConnectionActions connection={gallery.connection} mode={offline ? "offline" : "new"} />}
        {(offline || broken) && <Button variant="ghost" disabled={!!gallery.connection.pending} onClick={manage}>{t["nav.settings"]}</Button>}
      </div>} /></div>;
  }
  if (gallery.failure) return <EmptyState size="module" fill text={t["gallery.operationFailed"]}
    cta={{ label: t["gallery.retry"], onClick: gallery.retry }} />;
  if (!loaded || locateMedia) return <SkeletonRows count={5} />;
  return <Browser key={session} session={session} galleryId={galleryId}
    requested={requested} onLocated={setRequested} manage={manage} />;
}

const groupIcons = { none: Rows3, year: Calendar, month: CalendarRange, day: CalendarDays };

function MonthJump({ months, current, label, compact, jump }: {
  months: GalleryTimeline["months"];
  current: string;
  label: (month: string) => string;
  compact: boolean;
  jump: (month: string) => void;
}) {
  const { t, lang } = useT();
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState("");
  const selectedYear = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => selectedYear.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);
  const { years, counts } = useMemo(() => {
    const counts = new Map(months.map(row => [row.month, row.count]));
    // The catalog returns newest first, independent of the grid direction.
    const years = [...new Set(months.filter(row => row.month !== "unknown").map(row => row.month.slice(0, 4)))];
    return { years, counts };
  }, [months]);
  const locale = lang === "zh" ? "zh-CN" : "en";
  const shortMonths = useMemo(() => {
    const format = new Intl.DateTimeFormat(locale, { month: "short" });
    return Array.from({ length: 12 }, (_, i) => format.format(new Date(2000, i, 1)));
  }, [locale]);
  const unknown = counts.get("unknown");
  const cells = Array.from({ length: 12 }, (_, index) => {
    const key = year + "-" + String(index + 1).padStart(2, "0");
    return { key, count: counts.get(key) ?? 0, index };
  });
  const peak = Math.max(1, ...cells.map(cell => cell.count));
  const close = () => {
    setOpen(false);
    anchor.current?.focus({ preventScroll: true });
  };
  const choose = (key: string) => {
    close();
    jump(key);
  };
  const title = t["gallery.jumpMonth"] + " · " + label(current);
  return <>
    <Button ref={anchor} variant="ghost" size={compact ? "icon-sm" : "xs"} active={open}
      title={title} aria-label={title} aria-haspopup="dialog" aria-expanded={open}
      onClick={() => {
        setYear(current === "unknown" ? years[0] ?? "" : current.slice(0, 4));
        setOpen(true);
      }}>
      <CalendarDays size={15} />{!compact && label(current)}
    </Button>
    <DropdownMenu open={open} anchorRef={anchor} onClose={close} side="top" keyboard
      className="w-96 max-w-[calc(100vw-1rem)]">
      <div role="dialog" aria-label={t["gallery.jumpMonth"]} className="p-2 tabular-nums"
        onKeyDown={event => {
          if (event.key !== "Tab") return;
          const buttons = event.currentTarget.querySelectorAll('button:enabled:not([tabindex="-1"])');
          if (event.target === buttons[event.shiftKey ? 0 : buttons.length - 1]) {
            event.preventDefault();
            close();
          }
        }}>
        {years.length > 0 && <div className="flex gap-3">
          <div className="flex max-h-56 shrink-0 flex-col gap-1 overflow-y-auto">
            {years.map(value => <Button key={value} variant="ghost" size="xs" active={year === value}
              ref={year === value ? selectedYear : undefined} tabIndex={year === value ? 0 : -1}
              aria-pressed={year === value} onClick={() => setYear(value)}>{value}</Button>)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex h-7 items-center justify-between px-1">
              <span className="text-section font-medium text-primary">{year}</span>
              <span className="text-caption text-secondary">{cells.reduce((sum, cell) => sum + cell.count, 0).toLocaleString(locale)}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {cells.map(({ key, count, index }) => <Button key={key} variant="ghost" size="xs"
                disabled={!count} aria-current={current === key ? "date" : undefined}
                className={`h-14 min-w-0 flex-col !gap-0 !px-0 enabled:hover:!border-strong ${current === key ? "!border-accent" : ""}`}
                style={count ? { backgroundColor: `rgb(var(--accent-rgb) / ${0.04 + 0.18 * Math.sqrt(count / peak)})` } : undefined}
                onClick={() => choose(key)}>
                <span className="text-control text-primary">{shortMonths[index]}</span>
                <span className="text-caption text-secondary">{count || "—"}</span>
              </Button>)}
            </div>
          </div>
        </div>}
        {unknown && <Button variant="ghost" size="xs" active={current === "unknown"}
          className="mt-2 w-full !justify-between" onClick={() => choose("unknown")}>
          {t["gallery.source.unknown"]}<span>{unknown.toLocaleString(locale)}</span>
        </Button>}
      </div>
    </DropdownMenu>
  </>;
}

function SortMenu({ query, sortBy, direction }: {
  query: GalleryQuery; sortBy: (value: GallerySort) => void; direction: (ascending: boolean) => void;
}) {
  const { t } = useT();
  const title = t[query.group === "none" ? "gallery.layout.sort" : "gallery.layout.within"];
  const labels = { name: t["gallery.name"], captured: t["gallery.date"], imported: t["gallery.importedAt"],
    pixels: t["gallery.layout.pixels"], bytes: t["gallery.layout.bytes"] };
  return <LibrarySortMenu title={title} value={query.sort ?? "captured"} ascending={!!query.ascending}
    options={sorts.map(value => ({ value, label: labels[value] }))} onSort={sortBy} onDirection={direction} />;
}

function Browser({ session, galleryId, requested, onLocated, manage }: {
  session: string; galleryId: string; requested?: string; onLocated: (id: undefined) => void; manage: () => void;
}) {
  const { gallery } = useLibraryData();
  const { selected, selectCollection, mutate } = gallery;
  const revision = [gallery.state?.importRevision, gallery.revision].join(":");
  const category = selected?.id ?? "";
  const objects = useObjectActions();
  const notify = useToast();
  const prefKey = `gallery:layout:${galleryId}:${category}`;
  const initialQuery = useMemo(() => ({ ...initial, category, ...readOrder(prefKey) }), [category, prefKey]);
  const preference = useLayoutPreference(prefKey);
  const [gridWidth, setGridWidth] = useState(0);
  const { mode, display } = preference;
  const { imports: { task, media } } = useLibraryData();
  const { blocked, present } = task;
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
  const [bind, size] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const narrow = size.width < 760;
  const scroll = useRef<HTMLDivElement>(null);
  const sequence = useRef(0);
  const keys = useMemo(() => switching ? [] : data?.assets.map(item => item.id) ?? [], [data, switching]);
  const selection = useMultiSelect({ keys, scopeKey: JSON.stringify([category, query.filter, query.starredOnly, query.month, query.search, query.page]), containerRef: scroll });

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
  const monthFormat = useMemo(() => new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en",
    { year: "numeric", month: "long", timeZone: "UTC" }), [lang]);
  const monthLabel = useCallback((value: string) => !/^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? t["gallery.source.unknown"]
    : monthFormat.format(new Date(value + "-01T00:00:00Z")), [monthFormat, t]);
  const months = useMemo(() => data?.months ?? [], [data]);
  const reorder = useCallback((patch: Partial<GalleryQuery>) => void load({ ...query, ...patch, page: selection.active ? query.page : 1 }), [load, query, selection.active]);
  const sortBy = useCallback((sort: GallerySort) => {
    if (sort === query.sort) return reorder({ ascending: !query.ascending });
    reorder({ sort, group: sort === "captured" || sort === "imported" ? query.group : "none" });
  }, [query, reorder]);
  const group = query.group ?? "month";
  const toolbar = useMemo(() => {
    const filter = (value: GalleryFilter) => void load({ ...query, filter: value, page: 1 });
    return {
      title: <LibraryTitle kind="gallery" title={selected?.name ?? t["gallery.allMedia"]} count={count}
        parent={selected ? { label: t["gallery.library"], onClick: () => selectCollection(null) } : undefined} />,
      search: { id: "gallery", value: search, onChange: (value: string) => setSearch(value.slice(0, 512)),
        placeholder: t["gallery.searchPlaceholder"] },
      controls: <ToolbarGroup>
        <SortMenu query={query} sortBy={sortBy} direction={ascending => reorder({ ascending })} />
        <LibraryIconSelect label={t["gallery.layout.group"]} value={group}
          options={groups.map(value => ({ value, label: t[`gallery.layout.${value}`], icon: groupIcons[value] }))}
          onChange={value => reorder({ group: value as GalleryQuery["group"] })} />
        <LibraryViewControls inCollection={!!selected} preference={preference}
          starredOnly={query.starredOnly} onStarredOnly={() => void load({ ...query, starredOnly: !query.starredOnly, page: 1 })} />
      </ToolbarGroup>,
      actions: <ToolbarGroup>
        <Button variant="ghost" size="icon-sm" title={t["gallery.manageIssues"]} aria-label={t["gallery.manageIssues"]}
          onClick={manage}><FileSearch size={16} /></Button>
        <SelectModeButton active={selection.active} onToggle={selection.active ? selection.exit : selection.enter} disabled={!selection.active && !count} />
        {inBackground ? <ImportTaskButton running={blocked} present={() => present()} /> : <ImportMenu toolbar disabled={blocked} choose={mode => media(mode, selected ?? undefined)} />}
      </ToolbarGroup>,
      trailing: narrow
        ? <SelectButton className={lang === "zh" ? "w-24" : "w-36"} variant="pill" options={filters} value={query.filter} onChange={value => filter(value as GalleryFilter)} />
        : <SegmentedToggle options={filters} value={query.filter} onChange={filter} />,
    };
  }, [search, inBackground, present, blocked, media, count, filters, load, selected, selectCollection, narrow, query, selection.active, selection.enter, selection.exit, t,
    mode, display, sortBy, reorder, group, preference, manage]);
  useToolbarContribution("module:library", toolbar);
  const targets = useMemo(() => gallery.collections.filter(item => item.id !== selected?.id), [gallery.collections, selected]);

  if (error) return <EmptyState size="module" fill text={t["gallery.operationFailed"]}
    cta={{ label: t[view ? "gallery.retry" : "nav.settings"], onClick: view ? () => void load(initialQuery) : manage }} />;
  if (!data || !view) return <SkeletonRows count={5} />;
  const { pages, page, limit, total } = data;
  const filtered = !!query.search || query.month !== "" || query.filter !== "all" || query.starredOnly;
  const changePage = (page: number) => void load({ ...query, page });
  const canJump = !switching && months.length > 0 && (months.length > 1 || pages > 1)
    && (group === "month" || group === "day" || (query.sort ?? "captured") === "captured");
  const jumpMonth = (month: string) => {
    // Match orderBy: capture groups follow the direction, NULLs always come last.
    const before = months.reduce((sum, row) => {
      const earlier = month === "unknown" || (query.ascending ? row.month < month : row.month > month);
      return earlier && row.month !== "unknown" ? sum + row.count : sum;
    }, 0);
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
  const actions: BatchAction[] = [
    ...collectionBatchActions(t, targets, item => batch({ kind: "move", category: item.id }),
      data.assets.some(item => item.collection && selection.selected.has(item.id))
        ? () => batch({ kind: "move", category: "" }) : undefined),
    { key: "star", label: t["gallery.star"], icon: Star, onClick: () => batch({ kind: "star", value: true }) },
    { key: "unstar", icon: StarOff, label: t["gallery.unstar"], onClick: () => batch({ kind: "star", value: false }) },
    { key: "trash", icon: Trash2, label: t["menu.moveToTrash"], variant: "ghost-danger",
      onClick: () => setTrash([...selection.selected]) },
  ];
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
    const action = (change: GalleryChange) => {
      close?.();
      void update([item.id], change);
    };
    const exportItem = (op: "copyImage" | "saveOriginal" | "reveal") => {
      void window.desktop.galleryMedia(session, { op, view, id: item.id }).catch(() =>
        notify(t[op === "saveOriginal" ? "media.saveHint" : "gallery.operationFailed"], "error"));
    };
    const navigation: MenuItem[] = i === undefined ? [] : [
      { label: t["gallery.view"], icon: menuIcon(item.kind !== "image" ? Play : Eye), onClick: () => jump(offset + i) },
    ];
    const organize: MenuItem[] = [
      {
        label: t[item.starred ? "gallery.unstar" : "gallery.star"],
        icon: menuIcon(item.starred ? StarOff : Star),
        onClick: () => action({ kind: "star", value: !item.starred }),
      },
      renameMenuItem(t, () => { close?.(); setRename(item); }),
    ];
    const membership = collectionMenuItems(t, {
      collections: targets, owners: item.collection ? [{ id: item.collection }] : [],
      move: category => action({ kind: "move", category }),
      remove: item.collection ? () => action({ kind: "move", category: "" }) : undefined,
    });
    const target = { ref: { kind: "media" as const, galleryId, assetId: item.id } };
    if (i === undefined) {
      if (item.kind === "image") navigation.push({ label: t["media.copyImage"], icon: menuIcon(Copy), onClick: () => exportItem("copyImage") });
      navigation.push({ label: t["media.saveAs"], icon: menuIcon(Download), onClick: () => exportItem("saveOriginal") },
        { label: t["root.reveal"], icon: menuIcon(FolderOpen), onClick: () => exportItem("reveal") });
    }
    return menuGroups(navigation, [...organize, ...membership], objects.menuSections(target, undefined, undefined, close).links,
      [{ label: t["menu.moveToTrash"], icon: menuIcon(Trash2), danger: true, onClick: () => {
        close?.();
        setTrash([item.id]);
      } }]);
  }

  return <div ref={bind} className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden"
    {...libraryFileDrop(blocked, files => media("drop", selected ?? undefined, files))}>

    <div inert={switching} aria-busy={switching} className="flex min-h-0 min-w-0 flex-1 flex-col pb-3">
      {!total ? <EmptyState size="module" fill title={selected?.name ?? t["gallery.allMedia"]}
        icon={<Images size={36} strokeWidth={1.4} className="text-[var(--accent-text)]" />} description={filtered ? t["gallery.noMatches"] : selected ? t["gallery.emptyCollection"] : t["gallery.emptyLibrary"]}
        cta={filtered ? { label: t["gallery.clear"], onClick: () => { setSearch(""); void load({ ...initialQuery, sort: query.sort, group: query.group, ascending: query.ascending }); } }
          : undefined}
        actions={!filtered && !blocked && !inBackground
          ? <ImportMenu disabled={blocked} choose={mode => media(mode, selected ?? undefined)} /> : undefined} /> :
        <GalleryGrid query={loadedQuery} sortBy={sortBy} onWidth={setGridWidth} viewing={current?.id} mode={mode} display={display} group={loadedQuery.group ?? "month"}
          galleryId={galleryId} scroll={scroll} view={view} items={data.assets} itemKeys={keys} selection={selection}
          targets={targets} monthLabel={monthLabel} destination={destination} onMonth={setVisibleMonth}
          open={i => jump(offset + i)} menu={menu} />}
    </div>
    {!selection.active && total > 0 && <>
      {(pages > 1 || canJump) && <div data-glass-surface
        className={`absolute ${size.width < 480 ? "bottom-16" : "bottom-3"} left-4 z-10 flex items-center gap-1 rounded-control border border-line/60 bg-surface p-1 text-caption tabular-nums text-secondary shadow-popover`}>
        {pages > 1 && <>
        <Button variant="ghost" size="icon-sm" aria-label={t["pdf.reader.previous"]} disabled={page <= 1} onClick={() => changePage(page - 1)}><ChevronLeft size={16} /></Button>
        <span className="min-w-12 px-1 text-center">{page} / {pages}</span>
        <Button variant="ghost" size="icon-sm" aria-label={t["pdf.reader.next"]} disabled={page >= pages} onClick={() => changePage(page + 1)}><ChevronRight size={16} /></Button>
        </>}
        {canJump && <MonthJump months={months} current={visibleMonth || months[0].month} label={monthLabel}
          compact={size.width < 600} jump={jumpMonth} />}
      </div>}
      <LibraryScale key={prefKey + mode} width={gridWidth} mode={mode} display={display}
        commit={scale => preference.change({ scale })} />
    </>}
    <BatchActionBar active={!switching && selection.active} selectedCount={selection.count} actions={actions} selectAllLabel={pages > 1 ? t["batch.selectPage"] : undefined} onSelectAll={selection.selectAll}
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
          selection.exit();
          return true;
        } catch (error) {
          notify(t[propertyErrorKey(error)], "error");
          return false;
        }
      }} />}
    <ConfirmDialog open={trash.length > 0} confirmLabel={t["menu.moveToTrash"]}
      message={(trash.length === 1 ? t["vault.trashConfirm"].replace("{name}", () => data.assets.find(a => a.id === trash[0])?.title ?? "")
        : t["vault.batchDeleteConfirm"].replace("{count}", String(trash.length))) + " " + t["gallery.trashHint"]}
      onClose={() => setTrash([])} onConfirm={async () => {
        setBusy(true);
        try {
          const { completed = [] } = await window.desktop.galleryMedia(session, { op: "trash", ids: trash });
          if (completed.length) {
            selection.exit();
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
