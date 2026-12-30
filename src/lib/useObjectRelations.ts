import { parseObjectUri } from "./objectLinks";
import { type ClipboardEvent, type RefObject, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useT } from "../i18n";
import type { ObjectRelation, ObjectTarget, RelationPart, RelationResult } from "../shared/models";
import { sharePending } from "./pendingRequests";
import { useMediaRevision } from "./mediaAccess";
import { useToast } from "./toast";
import { useObjectActions } from "./useObjectActions";
import { objectKey } from "../shared/objectUri";

const requests = {
  manual: new Map<string, Promise<RelationResult>>(),
  indexed: new Map<string, Promise<RelationResult>>(),
};
type Listener = (manualOnly: boolean, gallery: boolean) => void;
const listeners = new Set<Listener>();
let unsubscribe: (() => void) | undefined;

function notify(manualOnly: boolean, except?: Listener, gallery = false) {
  requests.manual.clear();
  if (!manualOnly) requests.indexed.clear();
  for (const listener of listeners) if (listener !== except) listener(manualOnly, gallery);
}

function subscribe(listener: Listener) {
  listeners.add(listener);
  if (!unsubscribe) {
    const off = window.desktop.onRelationsChanged(manualOnly => notify(manualOnly));
    // A scope change must clear media synchronously, before the debounced
    // relations-changed event starts the next authorized read.
    const gallery = window.desktop.onGalleryChanged(() => notify(false, undefined, true));
    unsubscribe = () => { off(); gallery(); };
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      unsubscribe?.();
      unsubscribe = undefined;
    }
  };
}

interface Slice {
  data?: RelationResult;
  pending: boolean;
  failed: boolean;
}

function useRelationPart(part: RelationPart, scope: string, subject: RefObject<ObjectTarget | undefined>, active: boolean) {
  const revision = useRef(0);
  const stale = useRef(true);
  const visible = useRef(false);
  const [state, setState] = useState<Slice>();
  const watching = active || !!state;
  const load = useCallback(async (rebuild = false) => {
    const source = subject.current;
    if (!source) return;
    const request = ++revision.current;
    stale.current = false;
    setState(prev => ({ data: prev?.data, pending: true, failed: false }));
    try {
      const key = JSON.stringify([scope, source.ref]);
      if (rebuild) requests[part].delete(key);
      const data = await sharePending(requests[part], key, () => window.desktop.objectRelations(source, part, rebuild));
      if (request !== revision.current) return;
      const ref = subject.current?.ref;
      if (ref && !("path" in ref) && objectKey(ref) !== objectKey(data.subject.ref)) throw Error("STALE_QUERY");
      subject.current = data.subject;
      setState({ data, pending: false, failed: false });
      return data;
    } catch {
      // A failed authorization must never leave the previous endpoints usable.
      if (request === revision.current) setState({ pending: false, failed: true });
    }
  }, [part, scope, subject]);
  const invalidate = useCallback<Listener>((manualOnly, gallery) => {
    if (manualOnly && part !== "manual") return;
    stale.current = true;
    revision.current++;
    if (gallery) setState({ pending: true, failed: false });
    else if (visible.current) void load();
  }, [part, load]);
  useLayoutEffect(() => {
    if (!watching) return;
    const off = subscribe(invalidate);
    return () => {
      off();
      revision.current++;
      stale.current = true;
    };
  }, [watching, invalidate]);
  useLayoutEffect(() => {
    visible.current = active;
    if (active && stale.current) void load();
  }, [active, load]);
  return { ...state, load, invalidate };
}

// Callers key the mounted view by target and visibility scope. Only an opened
// tab subscribes. While hidden it records invalidations without issuing IPC.
export function useObjectRelations(target: ObjectTarget | undefined, enabled = true) {
  const { relationScope, link } = useObjectActions();
  const { t } = useT();
  const toast = useToast();
  const active = !!target && enabled;
  const selection = useRef(0);
  // Share the resolved identity across both parts, even after a rename. Never
  // fall back to an old pathname when a later read fails.
  const subject = useRef(target);
  const manual = useRelationPart("manual", relationScope, subject, active);
  // Let the actionable list paint first and use its resolved identity. An
  // unreadable manual index must not prevent an independent reference lookup.
  const indexed = useRelationPart("indexed", relationScope, subject, active && !!(manual.data || manual.failed));
  const result = useMemo(() => {
    if (!manual.data) return indexed.data;
    if (!indexed.data) return manual.data;
    return {
      subject: manual.data.subject,
      rows: [...manual.data.rows, ...indexed.data.rows],
      incomplete: manual.data.incomplete || indexed.data.incomplete,
    };
  }, [manual.data, indexed.data]);
  const pending = active && (manual.pending !== false || indexed.pending !== false);
  const failed = !!(manual.failed || indexed.failed);

  async function refresh(rebuild = false) {
    if (rebuild) {
      const data = await indexed.load(true);
      if (data) {
        notify(false, indexed.invalidate);
        if (!data.incomplete) toast(t["relations.rebuilt"], "success");
      }
    } else {
      void manual.load();
      if (indexed.data || indexed.failed) void indexed.load();
    }
  }

  const [picking, showPicker] = useState(false);
  const setPicking = useCallback((open: boolean) => {
    selection.current++;
    showPicker(open);
  }, []);
  const [unlink, setUnlink] = useState<ObjectRelation>();
  const hasMedia = useMemo(() => target?.ref.kind === "media" || !!result?.rows.some(row => row.other.ref.kind === "media"),
    [target?.ref.kind, result]);
  useMediaRevision(active && hasMedia);
  useLayoutEffect(() => {
    if (!active) return;
    const off = subscribe((_, gallery) => {
      if (!gallery) return;
      selection.current++;
      setUnlink(undefined);
    });
    return () => { selection.current++; off(); };
  }, [active]);

  async function relate(uri: string) {
    if (!result) return;
    // Signing a file can outlive the picker. Cancel before dispatching a write.
    const request = ++selection.current;
    const source = await link(result.subject);
    if (!source || request !== selection.current) return;
    if (source === uri) return toast(t["relations.self"], "error");
    try {
      const changed = await window.desktop.relateObjects(source, uri, false);
      if (request !== selection.current) return;
      if (!changed) toast(t["relations.duplicate"], "error");
      setPicking(false);
      // A successful write schedules exactly one manual-only notification.
      if (!changed) void manual.load();
    } catch {
      if (request === selection.current) toast(t["relations.failed"], "error");
    }
  }

  async function remove() {
    if (!unlink?.pair) return;
    try {
      const changed = await window.desktop.relateObjects(...unlink.pair, true);
      if (!changed && listeners.has(manual.invalidate)) void manual.load();
    } catch (error) {
      if (listeners.has(manual.invalidate)) toast(t["relations.failed"], "error");
      throw error;
    }
  }

  function onPaste(event: ClipboardEvent<HTMLElement>) {
    // Picker and confirmation portals must handle their own input.
    if (!result || picking || unlink || !event.currentTarget.contains(event.target as Node)) return;
    const uri = event.clipboardData.getData("text/plain").trim();
    if (!parseObjectUri(uri)) return;
    event.preventDefault();
    void relate(uri);
  }

  return { result, failed, pending, manualReady: !!manual.data, manualCount: manual.data?.rows.length ?? null, indexedReady: !!indexed.data, refresh,
    onPaste, picking, setPicking, unlink, setUnlink, relate, remove };
}
