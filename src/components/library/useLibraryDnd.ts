import {useLibraryData} from "./LibraryDataProvider";
import {useCatalogActions} from "./useCatalog";
import type { useGalleryCollections } from "./useGalleryCollections";
import { useCallback, useState } from "react";
import {
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useT } from "../../i18n";
import { noteIndexTarget, visibleLibraryHits } from "../../lib/libraryDropTargets";
import { useToast } from "../../lib/toast";
import type { GalleryCategory, PdfDocument } from "../../shared/models";
import type { CollectionData } from "../collectionTypes";
import type { PdfCollectionData } from "../pdf/types";
import type { NoteLibrary } from "./useNoteLibrary";
import type { usePdfCollections } from "../pdf/usePdfCollections";

export type LibraryDragState =
  | { kind: "note"; title: string; paths: string[] }
  | { kind: "note-collection"; collection: CollectionData }
  | { kind: "pdf-doc"; title: string }
  | { kind: "pdf-collection"; collection: PdfCollectionData }
  | { kind: "canvas-file"; title: string }
  | { kind: "gallery-collection"; collection: GalleryCategory }
  | { kind: "canvas-collection"; collection: { name: string; icon?: string; color?: string; count: number } }
  | null;

interface Params {
  gallery: ReturnType<typeof useGalleryCollections>;
  note: NoteLibrary;
  pdfDocuments: PdfDocument[];
  pdfCols: ReturnType<typeof usePdfCollections>;
}

// Library content and the persistent sidebar share one drag context.
export function useLibraryDnd({ gallery, note, pdfDocuments, pdfCols }: Params) {
  const { t } = useT();
  const showToast = useToast();
  const {catalog}=useLibraryData();
  const pdf=catalog.source("pdf"), canvas=catalog.source("canvas");
  const pdfActions=useCatalogActions(pdf),boardActions=useCatalogActions(canvas);
  const [drag, setDrag] = useState<LibraryDragState>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const collisionDetection = useCallback<CollisionDetection>((args) => {
    const kind = args.active.data.current?.kind;
    if (kind === "note" || kind === "canvas-file" || kind === "pdf-doc") {
      const target = kind === "canvas-file" ? "canvas-target" : "pdf-target";
      const collection = kind === "canvas-file" ? "canvas-collection" : "pdf-collection";
      return kind === "note" ? visibleLibraryHits(args) : visibleLibraryHits({
        ...args,
        droppableContainers: args.droppableContainers.filter(({ data }) =>
          data.current?.kind === target || data.current?.kind === collection),
      });
    }
    return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter(
      container => container.data.current?.kind === kind,
    ) });
  }, []);

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current;
    if (data?.kind === "note") {
      const paths = Array.isArray(data.paths) ? data.paths as string[] : [];
      setDrag({ kind: "note", title: String(data.title ?? ""), paths });
    } else if (data?.kind === "collection") {
      const collection = note.collections.find((entry) => entry.id === data.id);
      if (collection) setDrag({ kind: "note-collection", collection });
    } else if (data?.kind === "pdf-doc") {
      const doc = pdfDocuments.find((entry) => entry.id === data.id);
      if (doc) setDrag({ kind: "pdf-doc", title: doc.title });
    } else if (data?.kind === "canvas-file") {
      setDrag({ kind: "canvas-file", title: String(data.title ?? "") });
    } else if (data?.kind === "gallery-collection") {
      const collection = gallery.collections.find(entry => entry.id === data.id);
      if (collection) setDrag({ kind: "gallery-collection", collection });
    } else if (data?.kind === "pdf-collection") {
      const collection = pdfCols.collections.find((entry) => entry.id === data.id);
      if (collection) setDrag({ kind: "pdf-collection", collection });
    } else if (data?.kind === "canvas-collection") {
      const node = canvas?.nodes.find((entry) => entry.id === data.id && !entry.parentId);
      if (node) setDrag({ kind: "canvas-collection", collection: {
        name: node.name, icon: node.icon, color: node.color, count: node.count,
      } });
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDrag(null);
    const { active, over } = event;
    if (!over) return;
    const data = active.data.current;
    const overId = String(over.id);

    if (data?.kind === "note") {
      const collectionId = noteIndexTarget(over) ?? (overId.startsWith("coll-") ? overId.slice(5) : null);
      if (!collectionId) return;
      const paths = Array.isArray(data.paths) ? data.paths as string[] : [];
      if (paths.length > 0) note.handleMoveNotesToCollection(collectionId, paths);
      return;
    }
    if (data?.kind === "collection") {
      if (!overId.startsWith("coll-") || active.id === over.id) return;
      const from = note.collections.findIndex((entry) => `coll-${entry.id}` === active.id);
      const to = note.collections.findIndex((entry) => `coll-${entry.id}` === overId);
      if (from !== -1 && to !== -1) note.handleReorderCollections(from, to);
      return;
    }
    if(data?.kind==="pdf-doc" || data?.kind==="canvas-file") {
      const board=data.kind==="canvas-file";
      const source=board?canvas:pdf;
      const relative=board?data.relative:data.relPath;
      const node=over.data.current?.node;
      if(!source || !node || !relative || !source.nodes.some(x=>x.id===node))return;
      void window.desktop.catalogList({repoId:source.repoId,relative}).then(async page=>{
        const row=page.rows[0];
        if(!row || row.availability!=="present")throw Error("STALE");
        await (board?boardActions:pdfActions).run("move",[row],{node});
      }).catch(()=>showToast(t["maintenance.stale"],"error"));
      return;
    }
    if (data?.kind === "pdf-collection" || data?.kind === "gallery-collection") {
      const store = data.kind === "gallery-collection" ? gallery : pdfCols;
      const prefix = store === gallery ? "gallerycoll-" : "pdfcoll-";
      if (!overId.startsWith(prefix) || active.id === over.id) return;
      const from = store.collections.findIndex(entry => prefix + entry.id === active.id);
      const to = store.collections.findIndex(entry => prefix + entry.id === overId);
      if (from !== -1 && to !== -1) store.reorderCollections(from, to);
      return;
    }
    if (data?.kind === "canvas-collection") {
      const prefix = "canvascoll-";
      if (!overId.startsWith(prefix) || active.id === over.id) return;
      const ids = (canvas?.nodes ?? []).filter(entry => !entry.parentId).map(entry => entry.id);
      const from = ids.indexOf(String(data.id));
      const to = ids.indexOf(overId.slice(prefix.length));
      if (from === -1 || to === -1 || from === to) return;
      const next = [...ids];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      void boardActions.run("reorder", [], { order: next });
    }
  };

  const handleDragCancel = useCallback(() => setDrag(null), []);

  return {
    drag,
    sensors,
    collisionDetection,
    handleDragStart,
    handleDragEnd,
    handleDragCancel,
  };
}
