import { useId, useRef, useState } from "react";
import { BookOpen, FileText, Folder, FolderOpen, Inbox, Pencil, Plus, Trash2 } from "lucide-react";
import { searchTerms, searchScore } from "../shared/search";
import Badge from "../components/Badge";
import BatchActionBar from "../components/BatchActionBar";
import Breadcrumbs from "../components/Breadcrumbs";
import Button from "../components/Button";
import Collapse from "../components/Collapse";
import ConfirmDialog from "../components/ConfirmDialog";
import DashedCard from "../components/DashedCard";
import DragPreview from "../components/DragPreview";
import EmptyState from "../components/EmptyState";
import ImageGallery from "../components/ImageGallery";
import ImageViewer from "../components/ImageViewer";
import ItemRow from "../components/ItemRow";
import RenameModal from "../components/RenameModal";
import SearchInput from "../components/SearchInput";
import SearchReceiver, { ReceiverEmpty } from "../components/SearchReceiver";
import SearchResultRow from "../components/SearchResultRow";
import SectionCard from "../components/SectionCard";
import SectionHeading from "../components/SectionHeading";
import SelectModeButton from "../components/SelectModeButton";
import { CoverSelection, SELECTED_COVER_CLASSES } from "../components/SelectionCheck";
import TabStrip from "../components/TabStrip";
import { ToolbarCreateButton, ToolbarEditButton, ToolbarGroup, ToolbarSortMenu, ToolbarSplitButton } from "../components/ToolbarControls";
import desk from "../components/Desk.module.css";
import emerald from "../components/assets/seal-emerald.png";
import diamond from "../components/assets/seal-diamond.png";
import genesis from "../components/assets/seal-genesis.png";
import { TAG_COLORS } from "../lib/colors";
import { useMultiSelect } from "../lib/useMultiSelect";
import { selectionEdgeAt } from "../lib/selectionEdge";
import { useSearchNavigation } from "../lib/useSearchNavigation";
import { useToast } from "../lib/toast";
import { Line, Sample, useCopy } from "./ShowcaseKit";

export function Lists() {
  const { copy, t, titles } = useCopy();
  const toast = useToast();
  const containerRef = useRef<HTMLDivElement>(null);
  const original = [...titles, copy.sample].map((title, id) => ({ id, title }));
  const [items, setItems] = useState(original);
  const [active, setActive] = useState(0);
  const [rename, setRename] = useState<number | null>(null);
  const [remove, setRemove] = useState<number[]>([]);
  const keys = items.map(item => item.id);
  const selection = useMultiSelect({ keys, scopeKey: "sample", containerRef });
  function reset() {
    selection.exit();
    setItems(original);
    setActive(0);
  }
  return (
    <Sample name="ItemRow · SelectModeButton · SelectionCheck · BatchActionBar" note={copy.listHelp}
      tools={<Line>
        <Button variant="plain" size="xs" onClick={reset}>{copy.reset}</Button>
        <SelectModeButton active={selection.active} disabled={!items.length}
          onToggle={selection.active ? selection.exit : selection.enter} />
      </Line>}>
      <div ref={containerRef} tabIndex={-1} className="relative min-h-60 pb-16 outline-none">
        {!items.length && <EmptyState size="card" text={copy.empty} cta={{ label: copy.reset, onClick: reset }} />}
        {items.map(({ id, title }, index) => {
          const checked = selection.isSelected(id);
          const open = () => { setActive(id); toast(title); };
          return (
            <ItemRow key={id} title={title} leading={<FileText size={15} />} active={!selection.active && active === id}
              selectable={selection.active} checked={checked} selected={checked}
              selectionEdge={selectionEdgeAt(keys, index, selection.selected) ?? undefined}
              onPrimaryClick={event => selection.active ? selection.toggle(id, event) : open()}
              meta={`12/0${6 - id}`} trailing={id === 0 && <Badge variant="outline">{copy.research}</Badge>}
              menuItems={selection.active ? undefined : [
                { label: copy.open, icon: <BookOpen size={14} />, onClick: open },
                { label: t["menu.rename"], icon: <Pencil size={14} />, onClick: () => setRename(id) },
                { label: copy.remove, icon: <Trash2 size={14} />, danger: true, onClick: () => setRemove([id]) },
              ]} />
          );
        })}
        <BatchActionBar active={selection.active} selectedCount={selection.count}
          actions={[{ key: "remove", label: copy.remove, icon: Trash2, variant: "ghost-danger",
            onClick: () => setRemove([...selection.selected]) }]}
          onSelectAll={selection.selectAll} onDeselectAll={selection.clear} onExit={selection.exit} />
      </div>
      <RenameModal open={rename != null} initialValue={items.find(item => item.id === rename)?.title ?? ""}
        onClose={() => setRename(null)} onSubmit={title => setItems(items.map(item => item.id === rename ? { ...item, title } : item))} />
      <ConfirmDialog open={!!remove.length} message={copy.removeConfirm} confirmLabel={copy.remove}
        onClose={() => setRemove([])} onConfirm={() => {
          const next = items.filter(item => !remove.includes(item.id));
          setItems(next);
          if (remove.includes(active)) setActive(next[0]?.id ?? -1);
          selection.exit();
          toast(copy.removed, { action: { label: t["common.undo"], onClick: () => setItems(items) } });
        }} />
    </Sample>
  );
}

export function Cards() {
  const { copy, titles } = useCopy();
  const [folded, setFolded] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [count, setCount] = useState(0);
  const add = () => { setCount(n => n + 1); setFolded(false); };
  return <>
    <Sample name="SectionHeading · SectionAddButton · EmptyState">
      <SectionHeading title={copy.collection} count={count} add={{ label: copy.add, onClick: add }}
        collapsible={{ label: copy.fold, collapsed: folded, onToggle: () => setFolded(!folded) }}>
        {count > 0 && <Button variant="plain" size="xs" onClick={() => setCount(0)}>{copy.reset}</Button>}
      </SectionHeading>
      <Collapse open={!folded}>
        {count ? Array.from({ length: count }, (_, i) => <ItemRow key={i} title={`${titles[i % titles.length]} · ${i + 1}`} />) :
          <EmptyState size="module" title={copy.empty} icon={<Inbox size={30} />} cta={{ label: copy.add, onClick: add, icon: <Plus size={14} /> }} />}
      </Collapse>
    </Sample>
    <Sample name="SectionCard · collapsed / accent / tintColor / full / overlay">
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <SectionCard icon={Folder} title={copy.collection} count={3} onToggle={() => setCollapsed(!collapsed)} collapsed={collapsed}>
          {titles.map(title => <ItemRow key={title} title={title} />)}
        </SectionCard>
        <SectionCard title={titles[0]} accent><EmptyState size="card" text={copy.empty} /></SectionCard>
        <SectionCard title={titles[1]} tintColor={TAG_COLORS[1]}>{copy.details}</SectionCard>
        <SectionCard title={titles[2]} tintColor={TAG_COLORS[2]} tintScope="full" showHeader={false}>{copy.details}</SectionCard>
        <SectionCard title={copy.sample} overlay><EmptyState size="card" text={copy.empty} /></SectionCard>
      </div>
    </Sample>
    <Sample name="DashedCard · DragPreview">
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <DashedCard shape="control" className="p-3 text-tertiary">{copy.empty}</DashedCard>
        <DashedCard shape="card" onClick={add} label={copy.add} className="flex items-center justify-center gap-2 p-3">
          <Plus size={14} />{copy.add} · {count}
        </DashedCard>
      </div>
      <Line>{(["row", "pill", "card"] as const).map(shape =>
        <DragPreview key={shape} shape={shape} className="px-5 py-2 text-caption">{shape}</DragPreview>)}</Line>
    </Sample>
  </>;
}

export function Navigation() {
  const { copy, titles, t } = useCopy();
  const [tabs, setTabs] = useState(titles.map((title, i) => ({ id: String(i), title })));
  const [active, setActive] = useState<string | null>("0");
  const [sort, setSort] = useState("time");
  const [ascending, setAscending] = useState(true);
  const [split, setSplit] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const nextId = useRef(titles.length);
  const current = tabs.find(tab => tab.id === active);
  function create() {
    const id = String(nextId.current++);
    setTabs([...tabs, { id, title: `${copy.sample} ${Number(id) + 1}` }]);
    setActive(id);
  }
  function close(id: string) {
    const next = tabs.filter(tab => tab.id !== id);
    setTabs(next);
    if (id === active) setActive(next[0]?.id ?? null);
  }
  function reorder(id: string, to: number) {
    const next = [...tabs];
    next.splice(to, 0, ...next.splice(next.findIndex(tab => tab.id === id), 1));
    setTabs(next);
  }
  const ordered = [...tabs].sort((a, b) => (ascending ? 1 : -1) *
    (sort === "time" ? Number(a.id) - Number(b.id) : a.title.localeCompare(b.title)));
  return (
    <Sample name="TabStrip · SortableList · Breadcrumbs · ToolbarControls" note={copy.tabHint}>
      <div className={`${desk.materials} isolate overflow-hidden rounded-control border border-line`}>
        <div className="app-header relative flex h-11 items-stretch">
          <TabStrip items={tabs.map(tab => ({ ...tab, icon: <FileText size={14} /> }))} activeId={active}
            closeLabel={copy.close} onSelect={setActive} onClose={close} onReorder={reorder} />
        </div>
        <div className="toolbar-band relative flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <div className="min-w-0 flex-auto">
            <Breadcrumbs parents={[{ label: t["nav.library"], onClick: () => setActive(null) }]}
              current={current?.title ?? copy.collection} icon={FolderOpen} />
          </div>
          <ToolbarGroup>
            <ToolbarSortMenu title={copy.sort} value={sort} options={[{ value: "time", label: copy.time }, { value: "name", label: copy.title }]}
              ascending={ascending} onDirection={setAscending} onSort={setSort} />
            {current && <ToolbarEditButton label={copy.edit} onClick={() => setRenaming(true)} />}
            <ToolbarSplitButton active={split} onClick={() => setSplit(!split)} />
            <ToolbarCreateButton label={copy.add} onClick={create} />
          </ToolbarGroup>
        </div>
        <div className={`grid min-h-36 gap-3 bg-base p-3 ${split ? "grid-cols-2" : ""}`}>
          <div className="min-w-0">
            {ordered.map(tab => <ItemRow key={tab.id} title={tab.title} active={active === tab.id} onPrimaryClick={() => setActive(tab.id)} />)}
            {!tabs.length && <EmptyState size="card" text={copy.empty} />}
          </div>
          {split && <SectionCard title={current?.title ?? copy.collection}>{current ? copy.details : copy.empty}</SectionCard>}
        </div>
      </div>
      <RenameModal open={renaming} onClose={() => setRenaming(false)} initialValue={current?.title ?? ""}
        onSubmit={title => setTabs(tabs.map(tab => tab.id === active ? { ...tab, title } : tab))} />
    </Sample>
  );
}

export function Search() {
  const { copy, t, titles } = useCopy();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("");
  const listId = useId();
  const prefix = listId + "-hit-";
  const options = [copy.ocean, copy.island].map((label, i) => ({ value: String(i), label, icon: <Folder size={14} /> }));
  const terms = searchTerms(query);
  const rows = titles.map((title, i) => ({ title, key: String(i), scope: String(i % 2), detail: options[i % 2].label + " / " + copy.sample }))
    .filter(row => (!scope || scope === row.scope) && searchScore(terms, row.title, row.detail) >= 0);
  const choose = (id: string | null) => { setScope(id ?? ""); nav.reset(); };
  const open = (row: typeof rows[number]) => toast(row.title);
  const nav = useSearchNavigation(rows, prefix, options.map(item => item.value), scope || null, choose, open);
  return (
    <Sample name="SearchReceiver · SearchResultRow · SearchHighlight" note={copy.searchHint}>
      <SearchReceiver options={options} allLabel={copy.all} value={scope} onChange={choose} state={rows.length ? "ready" : "idle"}
        count={rows.length} position={nav.activeId ? nav.index + 1 : undefined}
        input={<SearchInput type="search" role="combobox" aria-expanded aria-controls={listId} aria-activedescendant={nav.activeId}
          aria-label={copy.search} value={query} placeholder={copy.search} onKeyDown={event => {
            if (event.key !== "Tab") nav.onKeyDown(event);
          }} onChange={next => { setQuery(next); nav.reset(); }} />}>
        <div id={listId} role="listbox" aria-label={copy.search} className="min-h-0 flex-1 overflow-y-auto">
          {rows.length ? rows.map((row, i) => <SearchResultRow key={row.key} id={prefix + i} icon={FileText}
            title={row.title} detail={row.detail} terms={terms} active={nav.index === i} onSelect={() => open(row)} />)
            : <ReceiverEmpty text={t["global.empty"]} />}
        </div>
      </SearchReceiver>
    </Sample>
  );
}

export function Media() {
  const { copy, t } = useCopy();
  const [index, setIndex] = useState<number | null>(null);
  const [single, setSingle] = useState(false);
  const images = [
    { src: emerald, alt: t["growth.rank.emerald"] }, { src: diamond, alt: t["growth.rank.diamond"] },
    { src: genesis, alt: t["growth.rank.genesis"] },
  ];
  const shown = single ? images.slice(0, 1) : images;
  return <>
    <Sample name="ImageGallery · ImageViewer" note={copy.zoomHint} tools={
      <Button size="xs" variant="ghost" active={single} aria-pressed={single} onClick={() => setSingle(!single)}>1 / 3</Button>
    }>
      <ImageGallery images={shown} onImageClick={setIndex} imageClassName="!h-44 !object-contain" />
      <ImageViewer open={index !== null} images={shown} index={index ?? 0} onIndexChange={setIndex} onClose={() => setIndex(null)} />
    </Sample>
    <Sample name="image-tile · CoverSelection">
      <Line>{images.map(({ src, alt }, i) => (
        <div key={src} className={`image-tile relative w-36 overflow-hidden ${i ? "" : SELECTED_COVER_CLASSES}`}>
          <img src={src} alt={alt} className="size-full object-contain" />
          <CoverSelection checked={!i} />
        </div>
      ))}</Line>
    </Sample>
  </>;
}
