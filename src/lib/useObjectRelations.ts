import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import type { ObjectRelation, ObjectTarget, RelationResult } from "../shared/models";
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
  const pending = pendingRequests.get(key);
  if (pending && !rebuild) return pending;
  const job = window.desktop.objectRelations(target, rebuild).finally(() => {
    if (pendingRequests.get(key) === job) pendingRequests.delete(key);
  });
  pendingRequests.set(key, job);
  return job;
}

// Callers key the mounted view by target and visibility scope.
export function useObjectRelations(target: ObjectTarget) {
  const actions = useObjectActions();
  const scope = actions.relationScope;
  const { t } = useT();
  const toast = useToast();
  const revision = useRef(0);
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
      listeners.delete(refresh);
      if (!listeners.size) {
        unsubscribe?.();
        unsubscribe = undefined;
      }
    };
  }, [refresh]);

  const [picking, setPicking] = useState(false);
  const [unlink, setUnlink] = useState<ObjectRelation>();

  async function relate(uri: string) {
    if (!result) return;
    const source = await actions.link(result.subject);
    if (!source) return;
    if (source === uri) return toast(t["relations.self"], "error");
    try {
      const changed = await window.desktop.relateObjects(source, uri, false);
      if (!changed) toast(t["relations.duplicate"], "error");
      setPicking(false);
      await refresh();
    } catch { toast(t["relations.failed"], "error"); }
  }

  async function remove() {
    if (!unlink?.pair) return;
    try {
      await window.desktop.relateObjects(...unlink.pair, true);
      await refresh();
    } catch (error) {
      toast(t["relations.failed"], "error");
      throw error;
    }
  }

  return { result, failed, pending, refresh, picking, setPicking, unlink, setUnlink, relate, remove };
}
