import type { useGalleryCollections } from "./useGalleryCollections";
import { useCallback, useState } from "react";
import {
  PointerSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useT } from "../../i18n";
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
  | { kind: "gallery-collection"; collection: GalleryCategory }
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
  const [drag, setDrag] = useState<LibraryDragState>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const collisionDetection = useCallback<CollisionDetection>((args) => {
    const kind = args.active.data.current?.kind;
    if (kind === "note" || kind === "pdf-doc") return pointerWithin(args);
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
    } else if (data?.kind === "gallery-collection") {
      const collection = gallery.collections.find(entry => entry.id === data.id);
      if (collection) setDrag({ kind: "gallery-collection", collection });
    } else if (data?.kind === "pdf-collection") {
      const collection = pdfCols.collections.find((entry) => entry.id === data.id);
      if (collection) setDrag({ kind: "pdf-collection", collection });
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDrag(null);
    const { active, over } = event;
    if (!over) return;
    const data = active.data.current;
    const overId = String(over.id);

    if (data?.kind === "note") {
      if (!overId.startsWith("coll-")) return;
      const paths = Array.isArray(data.paths) ? data.paths as string[] : [];
      if (paths.length > 0) note.handleMoveNotesToCollection(overId.slice(5), paths);
      return;
    }
    if (data?.kind === "collection") {
      if (!overId.startsWith("coll-") || active.id === over.id) return;
      const from = note.collections.findIndex((entry) => `coll-${entry.id}` === active.id);
      const to = note.collections.findIndex((entry) => `coll-${entry.id}` === overId);
      if (from !== -1 && to !== -1) note.handleReorderCollections(from, to);
      return;
    }
    if (data?.kind === "pdf-doc") {
      if (!overId.startsWith("pdfcoll-")) return;
      const doc = pdfDocuments.find((entry) => entry.id === data.id);
      const collection = pdfCols.collections.find((entry) => entry.id === overId.slice(8));
      if (doc && collection) {
        pdfCols.movePaths(collection.id, [doc.relPath]);
        showToast(t["collections.moved"].replace("{name}", collection.name));
      }
      return;
    }
    if (data?.kind === "pdf-collection" || data?.kind === "gallery-collection") {
      const store = data.kind === "gallery-collection" ? gallery : pdfCols;
      const prefix = store === gallery ? "gallerycoll-" : "pdfcoll-";
      if (!overId.startsWith(prefix) || active.id === over.id) return;
      const from = store.collections.findIndex(entry => prefix + entry.id === active.id);
      const to = store.collections.findIndex(entry => prefix + entry.id === overId);
      if (from !== -1 && to !== -1) store.reorderCollections(from, to);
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
