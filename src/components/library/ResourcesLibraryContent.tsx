import { useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Edit3, Globe, Link2, Plus, Trash2 } from "lucide-react";
import { useT } from "../../i18n";
import { useSettings } from "../../lib/settings";
import { useToast } from "../../lib/toast";
import { useMultiSelect } from "../../lib/useMultiSelect";
import { selectionEdgeAt, type SelectionEdge } from "../../lib/selectionEdge";
import { hashColor, type PaletteColor } from "../../lib/colors";
import type { Resource, ResourceCollection } from "../../shared/models";
import Button from "../Button";
import Badge from "../Badge";
import BatchActionBar, { type BatchAction } from "../BatchActionBar";
import ConfirmDialog from "../ConfirmDialog";
import Spinner from "../Spinner";
import EmptyState from "../EmptyState";
import RetryNotice from "../RetryNotice";
import Input, { Textarea } from "../Input";
import ItemRow from "../ItemRow";
import Modal from "../Modal";
import SearchInput from "../SearchInput";
import SectionCard from "../SectionCard";
import SelectButton from "../SelectButton";
import SelectModeButton from "../SelectModeButton";
import { SkeletonRows } from "../Skeleton";
import SortableList from "../SortableList";
import { useToolbarContribution, type ToolbarContribution } from "../toolbar/ToolbarProvider";
import type { MenuItem } from "../ContextMenu";
import LibraryTitle, { LibraryCreateButton } from "./LibraryTitle";
import { DEFAULT_COLLECTION_ICON } from "../../lib/collectionIcons";
import SearchLimitHint from "./SearchLimitHint";
import { useLibraryData } from "./LibraryDataProvider";

function resourceDisplay(resource: Resource) {
  let domain = "";
  let icon = "";
  try {
    const url = new URL(resource.url);
    domain = url.hostname.replace(/^www\./, "");
    if (url.protocol === "https:") icon = `${url.origin}/favicon.ico`;
  } catch { /* Older entries may contain incomplete URLs. */ }
  const title = resource.title.trim();
  return { domain, icon, title: title !== resource.url ? title : "" };
}

function SiteIcon({ domain, icon }: { domain: string; icon: string }) {
  const [failed, setFailed] = useState(false);
  const palette = hashColor(domain);
  return (
    <span aria-hidden className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-control text-body font-semibold"
      style={{ color: palette.name, backgroundColor: palette.bg }}>
      {icon && !failed ? (
        <img src={icon} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
          className="size-4 object-contain" onError={() => setFailed(true)} />
      ) : domain ? domain[0].toUpperCase() : <Globe size={16} />}
    </span>
  );
}

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

/** Shared with the sidebar's collection section, which owns collection creation. */
export function isUniqueViolation(error: unknown): boolean {
  return /unique/i.test(String((error as Error)?.message ?? error));
}

function ResourceRowView({
  r,
  collection,
  selecting,
  selected,
  selectionEdge,
  onStartEdit,
  onDelete,
  onToggle,
  colorForCollection,
}: {
  r: Resource;
  collection: ResourceCollection | null;
  selecting: boolean;
  selected: boolean;
  selectionEdge?: SelectionEdge;
  onStartEdit: () => void;
  onDelete: () => void;
  onToggle: (event: React.MouseEvent<HTMLDivElement>) => void;
  colorForCollection: (collection: ResourceCollection) => PaletteColor;
}) {
  const { t } = useT();

  const { title, domain, icon } = resourceDisplay(r);
  const note = r.notes && `${t["resources.notes"]} · ${r.notes}`;
  const source = r.description && `${t["resources.description"]} · ${r.description}`;
  const menuItems: MenuItem[] = [
    { label: t["menu.openInBrowser"], icon: <Link2 size={14} />, onClick: () => window.desktop.openUrl(r.url) },
    { label: t["menu.edit"], icon: <Edit3 size={14} />, onClick: onStartEdit },
    { label: t["menu.delete"], icon: <Trash2 size={14} />, onClick: onDelete, danger: true },
  ];

  return (
    <ItemRow
      onPrimaryClick={(event) => {
        if (selecting) onToggle(event as React.MouseEvent<HTMLDivElement>);
        else window.desktop.openUrl(r.url);
      }}
      selected={selected}
      selectable={selecting}
      checked={selected}
      selectionEdge={selectionEdge}
      menuItems={menuItems}
      multiline
      leading={<SiteIcon key={icon} domain={domain} icon={icon} />}
      tooltip={[title || t["resources.noTitle"], note, source, r.url].filter(Boolean).join("\n")}
      title={
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate font-medium">{title || domain || r.url}</span>
          <span className="flex min-w-0 items-baseline gap-2 text-caption text-tertiary">
            <span className="truncate">{title ? domain || r.url : t["resources.noTitle"]}</span>
            {source && <span className="min-w-0 flex-1 truncate">{source}</span>}
          </span>
          {note && <span className="truncate text-control text-secondary">{note}</span>}
        </span>
      }
      meta={!selecting && collection && (
        <Badge className="max-w-[30%] self-center" palette={colorForCollection(collection)} title={collection.name}>
          <span className="truncate">{collection.name}</span>
        </Badge>
      )}
    />
  );
}

interface ResourceListHandlers {
  onReorder: (next: Resource[]) => void;
  onStartEdit: (resource: Resource) => void;
  onDelete: (resource: Resource) => void;
  selecting: boolean;
  selectedIds: ReadonlySet<number>;
  onToggleSelect: (resource: Resource, event: React.MouseEvent<HTMLDivElement>) => void;
  collectionsById: Map<number, ResourceCollection>;
  colorForCollection: (collection: ResourceCollection) => PaletteColor;
}

function ResourceList({ items, handlers }: { items: Resource[]; handlers: ResourceListHandlers }) {
  const {
    onReorder, onStartEdit, onDelete, selecting, selectedIds, onToggleSelect,
    collectionsById, colorForCollection,
  } = handlers;
  const itemKeys = useMemo(() => items.map((resource) => resource.id), [items]);
  return (
    <SortableList
      items={items}
      itemId={(resource) => String(resource.id)}
      onReorder={(from, to) => {
        const next = [...items];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        onReorder(next);
      }}
      renderItem={(resource, index) => (
        <ResourceRowView
          r={resource}
          collection={resource.collectionId === null ? null : collectionsById.get(resource.collectionId) ?? null}
          selecting={selecting}
          selected={selectedIds.has(resource.id)}
          selectionEdge={selectionEdgeAt(itemKeys, index, selectedIds) ?? undefined}
          onStartEdit={() => onStartEdit(resource)}
          onDelete={() => onDelete(resource)}
          onToggle={(event) => onToggleSelect(resource, event)}
          colorForCollection={colorForCollection}
        />
      )}
      renderOverlay={(resource) => {
        const { title, domain } = resourceDisplay(resource);
        return (
          <div className="flex min-w-0 items-center gap-2 px-2 py-1.5 text-body text-primary">
            <span className="truncate">{title || domain || resource.url}</span>
            {title && <span className="ml-auto truncate text-caption text-tertiary">{domain}</span>}
          </div>
        );
      }}
    />
  );
}

function ResourceSection({
  title,
  count,
  tintColor,
  collapsed,
  onToggle,
  items,
  handlers,
  className,
}: {
  title: ReactNode;
  count: number;
  tintColor?: PaletteColor;
  collapsed: boolean;
  onToggle: () => void;
  items: Resource[];
  handlers: ResourceListHandlers;
  className?: string;
}) {
  return (
    <SectionCard
      className={className}
      title={title}
      count={count}
      tintColor={tintColor}
      collapsed={collapsed}
      onToggle={onToggle}
    >
      <ResourceList items={items} handlers={handlers} />
    </SectionCard>
  );
}

function resourceUrl(value: string) {
  const url = value.trim();
  return HAS_SCHEME.test(url) ? url : `https://${url}`;
}

interface ResourceFormValues {
  description: string;
  url: string;
  title: string;
  notes: string;
  collectionId: number | null;
}

function ResourceFields({
  values,
  fetching,
  setFetching,
  onChange,
  error,
  collections,
  autoFocusField,
  enterField,
  onEnter,
}: {
  values: ResourceFormValues;
  fetching: boolean;
  setFetching: (value: boolean) => void;
  onChange: (next: ResourceFormValues) => void;
  error: string;
  collections: ResourceCollection[];
  autoFocusField?: "url" | "title";
  enterField?: "url" | "title";
  onEnter?: () => void;
}) {
  const { t } = useT();
  const [missing, setMissing] = useState(false);
  const latest = useRef(values);
  latest.current = values;
  const fetchDescription = async () => {
    const url = values.url;
    setFetching(true);
    const page = await window.desktop.fetchPageMetadata(resourceUrl(url)).catch(() => null);
    setFetching(false);
    if (latest.current.url !== url) return;
    setMissing(!page?.description);
    if (page?.description) {
      const current = latest.current;
      onChange({
        ...current,
        title: current.title.trim() || (page.title === resourceUrl(url) ? "" : page.title),
        description: page.description,
      });
    }
  };
  const enterProps = (field: "url" | "title") =>
    enterField === field && onEnter
      ? {
          onKeyDown: (event: React.KeyboardEvent) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing || event.repeat) return;
            event.preventDefault();
            onEnter();
          },
        }
      : {};

  return (
    <div className="space-y-4">
      <div>
        <label className="field-label">{t["resources.urlLabel"]}</label>
        <Input
          type="text"
          value={values.url}
          onChange={(event) => {
            setMissing(false);
            onChange({ ...values, url: event.target.value, description: "" });
          }}
          placeholder={t["resources.addUrl"]}
          autoFocus={autoFocusField === "url"}
          className="w-full"
          {...enterProps("url")}
        />
      </div>
      <div>
        <label className="field-label">{t["resources.titleLabel"]}</label>
        <Input
          type="text"
          value={values.title}
          onChange={(event) => onChange({ ...values, title: event.target.value })}
          placeholder={t["resources.title"]}
          autoFocus={autoFocusField === "title"}
          className="w-full"
          {...enterProps("title")}
        />
      </div>
      <div className="space-y-1.5 rounded-control bg-hover/50 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="field-label">{t["resources.description"]}</span>
          <Button variant="secondary" size="xs" disabled={fetching || !values.url.trim()} onClick={fetchDescription}>
            {fetching && <Spinner size={12} />}
            {t["resources.fetchDescription"]}
          </Button>
        </div>
        {values.description && <p className="break-words text-control leading-relaxed text-secondary">{values.description}</p>}
        {missing && <p role="status" className="text-caption text-tertiary">{t["resources.noDescription"]}</p>}
      </div>
      <div>
        <label className="field-label">{t["resources.notes"]}</label>
        <Textarea
          value={values.notes}
          onChange={(event) => onChange({ ...values, notes: event.target.value })}
          placeholder={t["resources.notesPlaceholder"]}
          rows={4}
          className="w-full resize-none"
        />
      </div>
      <div>
        <label className="field-label">{t["resources.collectionLabel"]}</label>
        <SelectButton
          value={values.collectionId === null ? "" : String(values.collectionId)}
          options={collections.map((collection) => ({ value: String(collection.id), label: collection.name }))}
          emptyLabel={t["collections.ungrouped"]}
          onChange={(value) => onChange({ ...values, collectionId: value === "" ? null : Number(value) })}
          ariaLabel={t["resources.collectionLabel"]}
          className="w-full"
        />
      </div>
      {error && <p className="text-caption text-danger">{error}</p>}
    </div>
  );
}

export default function ResourcesLibraryContent() {
  const { t } = useT();
  const { values: settings } = useSettings();
  const showToast = useToast();
  const { resourceLib } = useLibraryData();
  const {
    resources,
    collections,
    loaded,
    searchQuery,
    setSearchQuery,
    selectedCollectionId,
    selectedCollection,
    setSelectedCollection,
    colorForCollection,
    collectionGroups,
    collapsedCollections,
    toggleCollectionCollapse,
    addResource,
    updateResource,
    removeResource,
    moveResources,
    reorderResources,
  } = resourceLib;

  const collectionsById = useMemo(
    () => new Map(collections.map((collection) => [collection.id, collection])),
    [collections],
  );

  // Modal state
  const [saving, setSaving] = useState(false);
  const [fetching, setFetching] = useState(false);
  const busy = saving || fetching;
  const [showModal, setShowModal] = useState(false);
  const [modalUrl, setModalUrl] = useState("");
  const [modalTitle, setModalTitle] = useState("");
  const [modalDescription, setModalDescription] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [modalNotes, setModalNotes] = useState("");
  const [modalCollectionId, setModalCollectionId] = useState<number | null>(null);
  const [modalError, setModalError] = useState("");

  // Edit modal state
  const [editResource, setEditResource] = useState<Resource | null>(null);
  const [editUrl, setEditUrl] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editCollectionId, setEditCollectionId] = useState<number | null>(null);
  const [editError, setEditError] = useState("");

  // Delete confirm state
  const [deleting, setDeleting] = useState<Resource | null>(null);
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  // Keys follow what is actually on screen: grouped sections in "All", the flat
  // filtered list inside a collection. Shift ranges must match the visual order.
  const orderedResources = useMemo(
    () => (selectedCollectionId !== null
      ? resources
      : [...collectionGroups.groups.flatMap((group) => group.resources), ...collectionGroups.ungrouped]),
    [selectedCollectionId, resources, collectionGroups],
  );
  const resourceSelection = useMultiSelect({
    scopeKey: `${selectedCollectionId ?? ""}|${resourceLib.debouncedQuery}`,
    keys: orderedResources.map((resource) => resource.id),
    containerRef: scrollRef,
  });

  const selectedIds = Array.from(resourceSelection.selected);

  const resourceBatchActions: BatchAction[] = [];
  if (resourceSelection.count > 0) {
    const moveTargets = collections.filter((collection) => collection.id !== selectedCollectionId);
    if (moveTargets.length > 0) {
      resourceBatchActions.push({
        key: "moveToCollection",
        label: t["collections.moveTo"],
        variant: "primary",
        menu: moveTargets.map((collection) => ({
          key: String(collection.id),
          label: collection.name,
          onClick: () => {
            void moveResources(selectedIds, collection.id)
              .then(() => {
                showToast(t["collections.movedBatch"]
                  .replace("{count}", String(selectedIds.length))
                  .replace("{name}", collection.name));
                resourceSelection.clear();
              })
              .catch(() => showToast(t["common.actionFailed"], "error"));
          },
        })),
      });
    }
    resourceBatchActions.push({
      key: "removeFromCollection",
      label: t["collections.removeFrom"],
      onClick: () => {
        void moveResources(selectedIds, null)
          .then(() => {
            showToast(t["collections.removedBatch"].replace("{count}", String(selectedIds.length)));
            resourceSelection.clear();
          })
          .catch(() => showToast(t["common.actionFailed"], "error"));
      },
    });
    resourceBatchActions.push({
      key: "delete",
      label: t["batch.delete"],
      variant: "ghost-danger",
      onClick: () => setBatchDeleteOpen(true),
    });
  }

  const handleBatchDelete = async () => {
    setBatchDeleteOpen(false);
    const ids = Array.from(resourceSelection.selected);
    let failed = 0;
    for (const id of ids) {
      try {
        await removeResource(id);
      } catch {
        failed += 1;
      }
    }
    if (failed === 0) showToast(t["common.deleted"]);
    else showToast(t["common.deleteFailed"], "error");
    resourceSelection.exit();
  };

  const handleSaveNew = async () => {
    if (busy || !modalUrl.trim()) return;
    setSaving(true);
    const normalizedUrl = resourceUrl(modalUrl);
    try {
      const page = modalTitle.trim() ? null : await window.desktop.fetchPageMetadata(normalizedUrl).catch(() => null);
      await addResource(normalizedUrl, modalTitle.trim() || page?.title || normalizedUrl, modalNotes.trim(),
        modalCollectionId, modalDescription || page?.description || "");
    } catch (error) {
      setModalError(isUniqueViolation(error) ? t["resources.urlExists"] : String((error as Error)?.message ?? error));
      return;
    } finally {
      setSaving(false);
    }
    closeModal();
  };

  const closeModal = () => {
    setShowModal(false);
    setModalUrl("");
    setModalTitle("");
    setModalNotes("");
    setModalDescription("");
    setModalCollectionId(selectedCollectionId);
    setModalError("");
  };

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await removeResource(deleting.id);
    } catch {
      showToast(t["common.deleteFailed"], "error");
      return;
    }
    setDeleting(null);
    showToast(t["common.deleted"]);
  };

  const openEditModal = (resource: Resource) => {
    setEditResource(resource);
    setEditUrl(resource.url);
    setEditTitle(resourceDisplay(resource).title);
    setEditNotes(resource.notes);
    setEditDescription(resource.description);
    setEditCollectionId(resource.collectionId);
    setEditError("");
  };

  const closeEditModal = () => {
    setEditResource(null);
    setEditUrl("");
    setEditTitle("");
    setEditNotes("");
    setEditCollectionId(null);
    setEditError("");
  };

  const handleSaveEdit = async () => {
    if (busy || !editResource || !editUrl.trim()) return;
    setSaving(true);
    const url = resourceUrl(editUrl);
    try {
      await updateResource(
        editResource.id,
        url,
        editTitle.trim() || url,
        editNotes.trim(),
        editCollectionId,
        editDescription,
      );
    } catch (error) {
      setEditError(isUniqueViolation(error) ? t["resources.urlExists"] : String((error as Error)?.message ?? error));
      return;
    } finally {
      setSaving(false);
    }
    closeEditModal();
  };

  // Only the dragged list's rows are reordered; they keep the slots they
  // already occupy in the global order.
  const handleReorder = (next: Resource[]) => {
    void reorderResources(next).catch(() => {
      showToast(t["common.actionFailed"], "error");
    });
  };

  const listHandlers: ResourceListHandlers = {
    onReorder: handleReorder,
    onStartEdit: openEditModal,
    onDelete: setDeleting,
    selecting: resourceSelection.active,
    selectedIds: resourceSelection.selected,
    onToggleSelect: (resource, event) => resourceSelection.toggle(resource.id, { shiftKey: event.shiftKey }),
    collectionsById,
    colorForCollection,
  };

  const titleIcon = selectedCollection
    ? selectedCollection.icon || DEFAULT_COLLECTION_ICON
    : null;
  const headerTitle = selectedCollection ? selectedCollection.name : t["library.allResources"];

  const toolbar = useMemo<ToolbarContribution>(() => ({
    title: (
      <LibraryTitle
        title={headerTitle}
        icon={titleIcon}
        count={resources.length}
        action={selectedCollection ? (
          <Button variant="ghost" size="icon-xs" title={t["library.allResources"]} onClick={() => setSelectedCollection(null)}>
            <ArrowLeft size={14} />
          </Button>
        ) : undefined}
      />
    ),
    search: (
      <SearchInput
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder={t["resources.search"]}
      />
    ),
    trailing: (
      <LibraryCreateButton
        label={t["resources.add"]}
        onClick={() => { setModalCollectionId(selectedCollectionId); setShowModal(true); }}
      />
    ),
    actions: (
      <SelectModeButton
        active={resourceSelection.active}
        onToggle={resourceSelection.active ? resourceSelection.exit : resourceSelection.enter}
      />
    ),
  }), [
    headerTitle, resourceSelection.active, resourceSelection.enter, resourceSelection.exit,
    resources.length, searchQuery, selectedCollection, selectedCollectionId, setSearchQuery,
    setSelectedCollection, t, titleIcon,
  ]);

  useToolbarContribution("module:library", toolbar);

  return (
    <div className="h-full flex-1 min-w-0 flex flex-col overflow-hidden">
      <div ref={scrollRef} tabIndex={-1} className="flex-1 overflow-y-auto px-[clamp(16px,3%,44px)] py-6 focus:outline-none [scrollbar-gutter:stable]">
        {resourceLib.debouncedQuery.trim() && resources.length >= settings.search_result_limit && (
          <SearchLimitHint
            limit={settings.search_result_limit}
            messageKey="vault.resultLimitHint"
          />
        )}
        {!loaded && <SkeletonRows count={8} className="p-3" />}
        {resourceLib.loadFailed && (
          <RetryNotice message={t["resources.loadFailed"]} onRetry={() => void resourceLib.reload()} />
        )}
        {loaded && !resourceLib.loadFailed && resources.length === 0 && (
          <EmptyState
            size="module"
            icon={<Globe size={36} strokeWidth={1.4} className="text-[var(--accent-text)]" />}
            title={selectedCollection?.name ?? t["library.resourcesLibrary"]}
            description={searchQuery ? t["resources.emptySearch"] : t["resources.empty"]}
            cta={searchQuery
              ? { label: t["library.clearSearch"], onClick: () => setSearchQuery("") }
              : { label: t["resources.add"], onClick: () => { setModalCollectionId(selectedCollectionId); setShowModal(true); }, icon: <Plus size={14} /> }}
          />
        )}

        {/* Card view (All) */}
        {loaded && selectedCollectionId === null && resources.length > 0 && (
          <div className="mx-auto max-w-6xl">
            {collectionGroups.groups.map(({ collection, resources: items, color }) => (
              <ResourceSection
                key={collection.id}
                className="mb-4"
                title={collection.name}
                count={items.length}
                tintColor={color}
                collapsed={collapsedCollections.has(String(collection.id))}
                onToggle={() => toggleCollectionCollapse(String(collection.id))}
                items={items}
                handlers={listHandlers}
              />
            ))}
            {collectionGroups.ungrouped.length > 0 && (
              <ResourceSection
                className="mb-4"
                title={<span className="uppercase tracking-wide text-secondary">{t["collections.ungrouped"]}</span>}
                count={collectionGroups.ungrouped.length}
                collapsed={collapsedCollections.has("__ungrouped__")}
                onToggle={() => toggleCollectionCollapse("__ungrouped__")}
                items={collectionGroups.ungrouped}
                handlers={listHandlers}
              />
            )}
          </div>
        )}

        {/* Flat list (collection filtered) */}
        {loaded && selectedCollectionId !== null && (
          <div className="mx-auto max-w-6xl">
            <ResourceList items={resources} handlers={listHandlers} />
          </div>
        )}
      </div>

      {resourceSelection.active && (
        <BatchActionBar
          selectedCount={resourceSelection.count}
          actions={resourceBatchActions}
          onSelectAll={resourceSelection.selectAll}
          onExit={resourceSelection.exit}
        />
      )}

      <Modal
        open={showModal}
        title={t["resources.addTitle"]}
        onClose={() => { if (!busy) closeModal(); }}
        closeOnEscape={!busy}
        closeOnBackdrop={!busy}
        size="lg"
        footer={
          <>
            <Button variant="secondary" size="sm" disabled={busy} onClick={closeModal}>{t["resources.cancel"]}</Button>
            <Button variant="primary" size="sm" onClick={handleSaveNew} disabled={busy || !modalUrl.trim()}>{saving && <Spinner size={14} />}{t["resources.save"]}</Button>
          </>
        }
      >
        <div inert={saving} aria-busy={busy}>
          <ResourceFields
            fetching={fetching}
            setFetching={setFetching}
            values={{ description: modalDescription, url: modalUrl, title: modalTitle, notes: modalNotes, collectionId: modalCollectionId }}
            onChange={(next) => {
              setModalUrl(next.url);
              setModalTitle(next.title);
              setModalDescription(next.description);
              setModalNotes(next.notes);
              setModalCollectionId(next.collectionId);
            }}
            error={modalError}
            collections={collections}
            autoFocusField="url"
            enterField="url"
            onEnter={handleSaveNew}
          />
        </div>
      </Modal>

      <Modal
        open={editResource !== null}
        title={t["resources.editTitle"]}
        onClose={() => { if (!busy) closeEditModal(); }}
        closeOnEscape={!busy}
        closeOnBackdrop={!busy}
        size="lg"
        footer={
          <>
            <Button variant="secondary" size="sm" disabled={busy} onClick={closeEditModal}>{t["resources.cancel"]}</Button>
            <Button variant="primary" size="sm" onClick={handleSaveEdit} disabled={busy || !editUrl.trim()}>{saving && <Spinner size={14} />}{t["resources.save"]}</Button>
          </>
        }
      >
        <div inert={saving} aria-busy={busy}>
          <ResourceFields
            fetching={fetching}
            setFetching={setFetching}
            values={{ description: editDescription, url: editUrl, title: editTitle, notes: editNotes, collectionId: editCollectionId }}
            onChange={(next) => {
              setEditUrl(next.url);
              setEditTitle(next.title);
              setEditDescription(next.description);
              setEditNotes(next.notes);
              setEditCollectionId(next.collectionId);
            }}
            error={editError}
            collections={collections}
            autoFocusField="title"
            enterField="title"
            onEnter={handleSaveEdit}
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        message={t["resources.deleteConfirm"]}
        onConfirm={handleDelete}
        onClose={() => setDeleting(null)}
      />

      <ConfirmDialog
        open={batchDeleteOpen}
        message={t["resources.batchDeleteConfirm"].replace("{count}", String(resourceSelection.count))}
        confirmLabel={t["batch.delete"]}
        onConfirm={handleBatchDelete}
        onClose={() => setBatchDeleteOpen(false)}
      />
    </div>
  );
}
