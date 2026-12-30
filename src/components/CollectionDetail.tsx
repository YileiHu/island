import { useCallback, useLayoutEffect, useRef, useState, useMemo, type ComponentProps, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { noteIndexTarget, visibleLibraryHits } from "../lib/libraryDropTargets";
import { sortableInsertion } from "../lib/sortableInsertion";
import DragPreview from "./DragPreview";
import EmptyState from "./EmptyState";
import type ItemRow from "./ItemRow";
import SectionAddButton from "./SectionAddButton";
import SectionCard from "./SectionCard";
import { useT } from "../i18n";
import {
  DndContext,
  DragOverlay,
  closestCenter,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragStartEvent,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { resolveTagColor, type PaletteColor } from "../lib/colors";
import { selectionEdgeAt, type SelectionEdge } from "../lib/selectionEdge";
import { DROP_TARGET_INSET_CLASSES } from "./SelectionCheck";
import { useDragClickGuard } from "../lib/useDragClickGuard";
import type { CatalogIssue, NoteRef } from "../shared/models";

export interface NoteInfo extends NoteRef {
  relPath: string;
  ordinal: number;
  modifiedAt?: string | null;
  missing: boolean;
  reason?: CatalogIssue | "incomplete";
}

type RenderNote = (
  note: NoteInfo, groupId: string | null, bindings: Omit<ComponentProps<typeof ItemRow>, "title">,
) => ReactNode;

interface GroupView {
  id: string;
  name: string;
  color?: string;
  notes: NoteInfo[];
}

interface Props {
  indexTabs?: ReactNode;
  renderNote: RenderNote;
  scrollClassName: string;
  groups: GroupView[];
  revealGroup?: { id: string } | null;
  ungroupedNotes: NoteInfo[];
  collapsedGroups: Set<string>;
  ungroupedCollapsed: boolean;
  onToggleGroup: (id: string) => void;
  onToggleUngrouped: () => void;
  onGroupContextMenu: (e: React.MouseEvent, groupId: string) => void;
  onReorderGroups: (fromIndex: number, toIndex: number) => void;
  onMoveNote: (noteRelPath: string, fromGroupId: string | null, toGroupId: string | null, toIndex?: number) => void;
  onReorderNotes: (groupId: string | null, fromIndex: number, toIndex: number) => void;
  onCreateNote: (groupId?: string) => void;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  selectedKeys: ReadonlySet<string>;
}

// Returns the group containing the note, null for ungrouped, undefined when absent
function findNoteGroupId(relPath: string, groups: GroupView[], ungrouped: NoteInfo[]): string | null | undefined {
  for (const g of groups) {
    if (g.notes.some((n) => n.relPath === relPath)) return g.id;
  }
  if (ungrouped.some((n) => n.relPath === relPath)) return null;
  return undefined;
}

function makeGroupId(id: string) { return `group-${id}`; }
function makeNoteId(relPath: string) { return `note-${relPath}`; }
function parseGroupId(dndId: string) { return dndId.startsWith("group-") ? dndId.slice(6) : null; }
function parseNoteRelPath(dndId: string) { return dndId.startsWith("note-") ? dndId.slice(5) : null; }

const UNGROUPED = "ungrouped";

// Only actual group cards take part in a group sort. A note can land on
// another row or in the free space of a card, including an empty one.
const collectionCollision: CollisionDetection = (args) => {
  if (parseGroupId(String(args.active.id))) {
    return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter(
      container => parseGroupId(String(container.id)) !== null,
    ) });
  }
  const hits = visibleLibraryHits(args);
  const row = hits.find(hit => parseNoteRelPath(String(hit.id)) !== null);
  return row ? [row] : hits;
};

function NoteRows({ notes, groupId, collapsed, selectedKeys, renderNote }: {
  notes: NoteInfo[];
  groupId: string | null;
  collapsed: boolean;
} & Pick<Props, "selectedKeys" | "renderNote">) {
  const { t } = useT();
  const ids = useMemo(() => notes.map(note => makeNoteId(note.relPath)), [notes]);
  const keys = useMemo(() => notes.map(note => note.missing ? undefined : note.relPath), [notes]);
  if (!notes.length) return <EmptyState size="card" text={t["collections.dropNotesHere"]} />;
  return (
    <SortableContext items={ids} disabled={collapsed} strategy={verticalListSortingStrategy}>
      {notes.map((note, index) => (
        <SortableNoteRow key={note.relPath} note={note} groupId={groupId} renderNote={renderNote}
          selectionEdge={selectionEdgeAt(keys, index, selectedKeys) ?? undefined} />
      ))}
    </SortableContext>
  );
}

interface DividerProps {
  headerRef?: (node: HTMLDivElement | null) => void;
  collapsed: boolean;
  onToggle: () => void;
  onAdd: () => void;
  children: ReactNode;
}

function UngroupedCard({ count, headerRef, collapsed, onToggle, onAdd, children }: DividerProps & { count: number }) {
  const { t } = useT();
  const { isOver, setNodeRef } = useDroppable({ id: UNGROUPED });
  return (
    <SectionCard
      cardRef={setNodeRef}
      headerRef={headerRef}
      className={isOver ? DROP_TARGET_INSET_CLASSES : ""}
      title={t["collections.ungrouped"]}
      count={count}
      collapsed={count > 0 && collapsed}
      onToggle={count ? onToggle : undefined}
      headerActions={count > 0 && <SectionAddButton label={t["vault.newNote"]} onClick={onAdd} />}
      bodyClassName="py-1"
    >
      {children}
    </SectionCard>
  );
}

function SortableGroupCard({
  group, headerRef, collapsed, onToggle, onAdd, onGroupContextMenu, children,
}: DividerProps & Pick<Props, "onGroupContextMenu"> & { group: GroupView }) {
  const { t } = useT();
  const { listeners, setNodeRef, transform, transition, isDragging, isOver, active, activeIndex, overIndex } =
    useSortable({ id: makeGroupId(group.id) });
  const clickGuard = useDragClickGuard(isDragging);
  const color = resolveTagColor(group.name, group.color);
  return (
    <SectionCard
      cardRef={setNodeRef}
      headerRef={headerRef}
      style={{
        "--divider-dye": color.bar,
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
      } as React.CSSProperties}
      className={isOver && !isDragging && active
        ? parseNoteRelPath(String(active.id)) ? DROP_TARGET_INSET_CLASSES : sortableInsertion(activeIndex, overIndex)
        : ""}
      tintColor={color}
      title={group.name}
      count={group.notes.length}
      collapsed={collapsed}
      onToggle={onToggle}
      headerProps={{ ...listeners, ...clickGuard }}
      headerActions={
        <span onPointerDown={event => event.stopPropagation()}>
          <SectionAddButton label={t["vault.newNote"]} onClick={onAdd} />
        </span>
      }
      onHeaderContextMenu={event => onGroupContextMenu(event, group.id)}
      bodyClassName="py-1"
    >
      {children}
    </SectionCard>
  );
}

// Only the sortable bindings differ from an entry in the virtual index.
function SortableNoteRow({ note, groupId, selectionEdge, renderNote }: {
  note: NoteInfo;
  groupId: string | null;
  selectionEdge?: SelectionEdge;
  renderNote: RenderNote;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver, activeIndex, overIndex, active } =
    useSortable({ id: makeNoteId(note.relPath), disabled: note.missing ? { draggable: true, droppable: true } : undefined });
  const clickGuard = useDragClickGuard(isDragging);
  return renderNote(note, groupId, {
    rowRef: setNodeRef,
    ...(!note.missing && attributes),
    ...listeners,
    ...clickGuard,
    style: { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 },
    className: isOver && !isDragging && active && parseNoteRelPath(String(active.id))
      ? sortableInsertion(activeIndex, overIndex) : "",
    selectionEdge,
  });
}

// ---- Drag Overlay Note ----

function DragOverlayNote({ note }: { note: NoteInfo }) {
  return (
    <DragPreview className="flex items-center gap-2 px-3 py-1.5">
      <span className="text-body text-primary">{note.title}</span>
    </DragPreview>
  );
}

// ---- Drag Overlay Group ----

function DragOverlayGroup({ group, color }: { group: GroupView; color: PaletteColor }) {
  return (
    <SectionCard overlay title={group.name} count={group.notes.length} tintColor={color} />
  );
}

// ---- Main Component ----

export default function CollectionDetail({
  indexTabs, renderNote, scrollClassName, groups, revealGroup, ungroupedNotes, collapsedGroups,
  ungroupedCollapsed, onToggleGroup, onToggleUngrouped, onGroupContextMenu, onReorderGroups,
  onMoveNote, onReorderNotes, onCreateNote, scrollRef, selectedKeys,
}: Props) {
  const destination = useRef<HTMLDivElement | null>(null);
  const setDestination = useCallback((node: HTMLDivElement | null) => { destination.current = node; }, []);
  const revealed = useRef<typeof revealGroup>(null);
  useLayoutEffect(() => {
    if (!revealGroup || revealed.current === revealGroup) return;
    revealed.current = revealGroup;
    const header = destination.current;
    if (!header) return;
    header.querySelector<HTMLButtonElement>("button[aria-expanded]")?.focus({ preventScroll: true });
    header.scrollIntoView({ block: "start" });
    if (!collapsedGroups.has(revealGroup.id)) return;
    if (revealGroup.id) onToggleGroup(revealGroup.id);
    else onToggleUngrouped();
    // A collapsed last card has too little scroll range until the grid opens.
    requestAnimationFrame(() => {
      const transitions = header.parentElement?.getAnimations({ subtree: true })
        .filter((animation) => animation instanceof CSSTransition && animation.transitionProperty === "grid-template-rows");
      void Promise.allSettled((transitions ?? []).map((animation) => animation.finished)).then(() => {
        if (destination.current === header && revealed.current === revealGroup) header.scrollIntoView({ block: "start" });
      });
    });
  }, [revealGroup, collapsedGroups, onToggleGroup, onToggleUngrouped]);

  const [activeDrag, setActiveDrag] = useState<{ type: "group"; group: GroupView; color: PaletteColor } | { type: "note"; note: NoteInfo } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  const groupIds = useMemo(() => groups.map((g) => makeGroupId(g.id)), [groups]);
  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event;
    const gid = parseGroupId(active.id as string);
    if (gid) {
      const g = groups.find((x) => x.id === gid);
      if (g) {
        setActiveDrag({ type: "group", group: g, color: resolveTagColor(g.name, g.color) });
        return;
      }
    }
    const relPath = parseNoteRelPath(active.id as string);
    if (relPath) {
      for (const g of groups) {
        const n = g.notes.find((x) => x.relPath === relPath);
        if (n) { setActiveDrag({ type: "note", note: n }); return; }
      }
      const n = ungroupedNotes.find((x) => x.relPath === relPath);
      if (n) { setActiveDrag({ type: "note", note: n }); return; }
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveDrag(null);
    if (!over) return;

    // Group reorder
    const activeGroupId = parseGroupId(active.id as string);
    if (activeGroupId) {
      const overGroupId = parseGroupId(over.id as string);
      if (overGroupId && activeGroupId !== overGroupId) {
        const fromIdx = groups.findIndex((g) => g.id === activeGroupId);
        const toIdx = groups.findIndex((g) => g.id === overGroupId);
        if (fromIdx !== -1 && toIdx !== -1) {
          onReorderGroups(fromIdx, toIdx);
        }
      }
      return;
    }

    // Note operations
    const activeRelPath = parseNoteRelPath(active.id as string);
    if (!activeRelPath) return;

    const fromGroupId = findNoteGroupId(activeRelPath, groups, ungroupedNotes);
    if (fromGroupId === undefined) return;

    const overGroupId = noteIndexTarget(over) ?? parseGroupId(over.id as string);
    const overRelPath = parseNoteRelPath(over.id as string);

    if (over.id === UNGROUPED || overGroupId === "") {
      if (fromGroupId !== null) {
        onMoveNote(activeRelPath, fromGroupId, null);
        if (ungroupedCollapsed && !ungroupedNotes.length) onToggleUngrouped();
      }
    } else if (overGroupId) {
      // Dropped on a group card — move to that group
      if (fromGroupId !== overGroupId) {
        onMoveNote(activeRelPath, fromGroupId, overGroupId);
      }
    } else if (overRelPath) {
      const toGroupId = findNoteGroupId(overRelPath, groups, ungroupedNotes);
      if (toGroupId === undefined) return;

      if (fromGroupId === toGroupId) {
        // Same group — reorder
        const containerNotes = toGroupId === null
          ? ungroupedNotes
          : (groups.find((g) => g.id === toGroupId)?.notes ?? []);
        const fromIdx = containerNotes.findIndex((n) => n.relPath === activeRelPath);
        const toIdx = containerNotes.findIndex((n) => n.relPath === overRelPath);
        if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
          onReorderNotes(toGroupId, fromIdx, toIdx);
        }
      } else {
        // Different container — move and insert at the drop position
        const toNotes = toGroupId === null
          ? ungroupedNotes
          : (groups.find((g) => g.id === toGroupId)?.notes ?? []);
        const toIdx = toNotes.findIndex((n) => n.relPath === overRelPath);
        onMoveNote(activeRelPath, fromGroupId, toGroupId, toIdx === -1 ? undefined : toIdx);
      }
    }
  };

  const rootRows = (
    <NoteRows notes={ungroupedNotes} groupId={null} collapsed={ungroupedCollapsed}
      selectedKeys={selectedKeys} renderNote={renderNote} />
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collectionCollision}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveDrag(null)}
    >
      {indexTabs}
      <div ref={scrollRef} data-drop-viewport="" tabIndex={-1} className={scrollClassName}>
        {!groups.length ? rootRows : (
          <div data-note-groups={activeDrag ? "dragging" : "idle"}>
            <SortableContext items={groupIds} strategy={verticalListSortingStrategy}>
              {groups.map(group => (
                <SortableGroupCard
                  key={group.id}
                  headerRef={revealGroup?.id === group.id ? setDestination : undefined}
                  group={group}
                  collapsed={collapsedGroups.has(group.id)}
                  onToggle={() => onToggleGroup(group.id)}
                  onAdd={() => onCreateNote(group.id)}
                  onGroupContextMenu={onGroupContextMenu}
                >
                  <NoteRows notes={group.notes} groupId={group.id} collapsed={collapsedGroups.has(group.id)}
                    selectedKeys={selectedKeys} renderNote={renderNote} />
                </SortableGroupCard>
              ))}
            </SortableContext>

            {(ungroupedNotes.length > 0 || activeDrag?.type === "note") && (
              <UngroupedCard
                count={ungroupedNotes.length}
                headerRef={revealGroup?.id === "" ? setDestination : undefined}
                collapsed={ungroupedCollapsed}
                onToggle={onToggleUngrouped}
                onAdd={() => onCreateNote()}
              >
                {rootRows}
              </UngroupedCard>
            )}
          </div>
        )}
      </div>

      {createPortal(
        <DragOverlay dropAnimation={null}>
          {activeDrag?.type === "note" ? (
            <DragOverlayNote note={activeDrag.note} />
          ) : activeDrag?.type === "group" ? (
            <DragOverlayGroup group={activeDrag.group} color={activeDrag.color} />
          ) : null}
        </DragOverlay>,
        document.body,
      )}
    </DndContext>
  );
}
