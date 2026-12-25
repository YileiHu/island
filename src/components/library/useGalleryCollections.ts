import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GalleryCommand, GalleryResult, GalleryState } from "../../shared/models";
import { useT } from "../../i18n";
import { useGalleryConnection } from "../../lib/useGalleryConnection";
import { useToast } from "../../lib/toast";
import { moveItem } from "../../lib/collectionOps";

type Catalog = NonNullable<GalleryResult["catalog"]>;
type Mutation = Extract<GalleryCommand, { op: "category" | "style" | "remove" | "reorder" | "batch" }>;

export function useGalleryCollections(visible: boolean) {
  const { t } = useT();
  const toast = useToast();
  const [expanded, setExpanded] = useState(false);
  const [importing, setImporting] = useState(false);
  const enabled = visible || expanded || importing;
  const [state, setState] = useState<GalleryState>();
  const connection = useGalleryConnection(setState);
  const [snapshot, setSnapshot] = useState<{ session: string; data: Catalog }>();
  const [failure, setFailure] = useState(false);
  const [retry, setRetry] = useState(0);
  const [revision, setRevision] = useState(0);
  const request = useRef(0);
  const session = state?.session;
  const currentSession = useRef(session);
  useEffect(() => { currentSession.current = session; }, [session]);
  const galleryId = state?.registration?.galleryId;
  const key = "ui_gallery_collection_" + galleryId;
  const [selection, setSelection] = useState<{ key: string; id: string | null }>();
  const catalog = session && snapshot?.session === session ? snapshot.data : undefined;
  const collections = useMemo(() => catalog?.categories ?? [], [catalog]);
  const saved = useMemo(() => galleryId ? localStorage.getItem(key) : null, [galleryId, key]);
  const id = selection?.key === key ? selection.id : saved;
  const selected = collections.find(item => item.id === id) ?? null;
  const selectCollection = useCallback((id: string | null) => {
    localStorage.setItem(key, id ?? "");
    setSelection({ key, id });
  }, [key]);

  useEffect(() => {
    // Keep health counts current while catalog details remain lazy.
    let alive = true;
    let checking = false;
    let changed = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        const next = await window.desktop.gallery("status");
        if (alive) setState(previous => previous && previous.session === next.session &&
          previous.healthRevision === next.healthRevision && previous.taskActive === next.taskActive &&
          previous.importRevision === next.importRevision && previous.issue === next.issue &&
          previous.registration?.galleryId === next.registration?.galleryId ? previous : next);
      } catch {
        if (alive) setState({ connected: false, registration: null, issue: "access" });
      } finally {
        checking = false;
        if (alive && changed) {
          changed = false;
          void check();
        }
      }
    };
    void check();
    const refresh = () => void check();
    const off = window.desktop.onGalleryChanged(() => {
      setRevision(n => n + 1);
      setRetry(n => n + 1);
      if (checking) changed = true;
      else refresh();
    });
    const timer = window.setInterval(refresh, 4000);
    const offHealth = window.desktop.onGalleryHealth(() => {
      if (checking) changed = true;
      else refresh();
    });
    window.addEventListener("focus", refresh);
    return () => { alive = false; off(); offHealth(); clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !session) return;
    const seq = ++request.current;
    setFailure(false);
    void window.desktop.galleryMedia(session, { op: "catalog" }).then(({ catalog }) => {
      if (catalog && seq === request.current) setSnapshot({ session, data: catalog });
    }).catch(() => { if (seq === request.current) setFailure(true); });
    return () => { request.current++; };
  }, [session, enabled, state?.importRevision, retry]);

  const mutate = useCallback(async (command: Mutation) => {
    if (!session) return;
    try {
      const result = await window.desktop.galleryMedia(session, command);
      if (!result.catalog || currentSession.current !== session) return;
      request.current++;
      setFailure(false);
      setSnapshot({ session, data: result.catalog });
      if (command.op === "batch") setRevision(n => n + 1);
      if (command.op === "batch" && command.change.kind === "move") {
        const { category } = command.change;
        const target = result.catalog.categories.find(item => item.id === category);
        const count = command.ids.length;
        const message = target
          ? t[count > 1 ? "collections.movedBatch" : "collections.moved"].replace("{name}", target.name)
          : t[count > 1 ? "collections.removedBatch" : "collections.removed"];
        toast(message.replace("{count}", String(count)));
      }
      return result;
    } catch { toast(t["gallery.operationFailed"], "error"); }
  }, [session, t, toast]);

  return useMemo(() => ({
    state, session, galleryId, collections, selected, selectedId: selected?.id ?? null,
    total: catalog?.total, loaded: !!catalog, failure, revision, selectCollection, setExpanded,
    connection, mutate, setImporting, retry: () => { setRetry(n => n + 1); setRevision(n => n + 1); },
    reorderCollections(from: number, to: number) {
      const ordered = moveItem(collections, from, to);
      if (ordered !== collections) void mutate({ op: "reorder", ids: ordered.map(item => item.id) });
    },
  }), [state, session, galleryId, collections, selected, catalog, failure, revision, selectCollection, connection, mutate]);
}
