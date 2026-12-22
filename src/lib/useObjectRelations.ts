import { parseObjectUri } from "./objectLinks";
import { type ClipboardEvent, useCallback, useLayoutEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import type { ObjectRelation, ObjectTarget, RelationResult } from "../shared/models";
import { sharePending } from "./pendingRequests";
import { useMediaRevision } from "./mediaAccess";
import { useToast } from "./toast";
import { useObjectActions } from "./useObjectActions";

const pendingRequests = new Map<string, Promise<RelationResult>>();

const listeners = new Set<() => void>();
let unsubscribe: (() => void) | undefined;
function notify(except?: () => void) {
  pendingRequests.clear();
  for (const listener of listeners) if (listener !== except) listener();
}

function requestRelations(scope: string, target: ObjectTarget, rebuild: boolean) {
  const key = JSON.stringify([scope, target.ref]);
  if (rebuild) pendingRequests.delete(key);
  return sharePending(pendingRequests, key, () => window.desktop.objectRelations(target, rebuild));
}

// Callers key the mounted view by target and visibility scope.
export function useObjectRelations(target: ObjectTarget) {
  const actions = useObjectActions();
  const scope = actions.relationScope;
  const { t } = useT();
  const toast = useToast();
  const revision = useRef(0);
  const selection = useRef(0);
  const subject = useRef(target);
  const [result, setResult] = useState<RelationResult>();
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(true);
  const refresh = useCallback(async (rebuild = false) => {
    const request = ++revision.current;
    setPending(true);
    try {
      const data = await requestRelations(scope, subject.current, rebuild);
      if (request !== revision.current) return;
      subject.current = data.subject;
      setResult(data);
      setFailed(false);
      if (rebuild) {
        notify(refresh);
        if (!data.incomplete) toast(t["relations.rebuilt"], "success");
      }
    } catch {
      if (request === revision.current) {
        setFailed(true);
        setResult(undefined);
      }
    } finally {
      if (request === revision.current) setPending(false);
    }
  }, [toast, t, scope]);

  useLayoutEffect(() => {
    void refresh();
    listeners.add(refresh);
    unsubscribe ??= window.desktop.onRelationsChanged(() => notify());
    return () => {
      revision.current++;
      selection.current++;
      listeners.delete(refresh);
      if (!listeners.size) {
        unsubscribe?.();
        unsubscribe = undefined;
      }
    };
  }, [refresh]);

  const [picking, showPicker] = useState(false);
  function setPicking(open: boolean) {
    selection.current++;
    showPicker(open);
  }
  const [unlink, setUnlink] = useState<ObjectRelation>();
  const hasMedia = target.ref.kind === "media" || !!result?.rows.some(row => row.other.ref.kind === "media");
  useMediaRevision(hasMedia);
  useLayoutEffect(() => {
    return window.desktop.onGalleryChanged(() => {
      revision.current++;
      pendingRequests.clear();
      if (!hasMedia) return;
      setResult(undefined);
      setUnlink(undefined);
    });
  }, [hasMedia]);

  async function relate(uri: string) {
    if (!result) return;
    // Signing a file can outlive the picker. Cancel before dispatching a write.
    const request = ++selection.current;
    const source = await actions.link(result.subject);
    if (!source || request !== selection.current) return;
    if (source === uri) return toast(t["relations.self"], "error");
    try {
      const changed = await window.desktop.relateObjects(source, uri, false);
      if (request !== selection.current) return;
      if (!changed) toast(t["relations.duplicate"], "error");
      setPicking(false);
      await refresh();
    } catch {
      if (request === selection.current) toast(t["relations.failed"], "error");
    }
  }

  async function remove() {
    if (!unlink?.pair) return;
    try {
      await window.desktop.relateObjects(...unlink.pair, true);
      if (listeners.has(refresh)) await refresh();
    } catch (error) {
      if (listeners.has(refresh)) toast(t["relations.failed"], "error");
      throw error;
    }
  }

  function onPaste(event: ClipboardEvent<HTMLElement>) {
    // Picker and confirmation portals must handle their own input.
    if (picking || unlink || !event.currentTarget.contains(event.target as Node)) return;
    const uri = event.clipboardData.getData("text/plain").trim();
    if (!parseObjectUri(uri)) return;
    event.preventDefault();
    void relate(uri);
  }

  return { result, failed, pending, refresh, onPaste, picking, setPicking, unlink, setUnlink, relate, remove };
}
