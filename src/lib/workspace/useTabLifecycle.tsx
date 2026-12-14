import { tabBehavior } from "./tabRegistry";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import ConfirmDialog from "../../components/ConfirmDialog";
import { useT } from "../../i18n";
import { TabSession } from "./sessions";
import type { WorkspaceTab } from "./types";

export function useTabLifecycle(tabs: WorkspaceTab[], activateDoc: (id: string) => void) {
  const { t } = useT();
  const previous = useRef(new Map<string, TabSession>());
  const sessions = useMemo(() => new Map(tabs.map(({ id }) =>
    [id, previous.current.get(id) ?? new TabSession()] as const)), [tabs]);
  useLayoutEffect(() => {
    for (const [id, session] of previous.current) {
      if (!sessions.has(id)) session.dispose();
    }
    previous.current = sessions;
  }, [sessions]);
  const [dirty, setDirty] = useState(() => new Set<TabSession>());
  const reportDirty = useCallback((session: TabSession, pending: boolean) => {
    setDirty((old) => {
      if (old.has(session) === pending) return old;
      const next = new Set(old);
      if (pending) next.add(session);
      else next.delete(session);
      return next;
    });
  }, []);
  const dirtyIds = useMemo(() => new Set([...sessions]
    .filter(([, session]) => dirty.has(session)).map(([id]) => id)), [sessions, dirty]);

  const [discard, setDiscard] = useState<{ ids: string[]; saveFailed: boolean; resolve: (approved: boolean) => void } | null>(null);
  useEffect(() => {
    if (discard && discard.ids.some((id) => !sessions.has(id))) {
      discard.resolve(false);
      setDiscard(null);
    }
  }, [sessions, discard]);

  // A library rename changes the tab ID. Flush before moving the file,
  // without offering to discard edits as part of a rename.
  const flushTab = useCallback(async (id: string) => {
    const session = previous.current.get(id);
    const guard = session?.guard;
    if (!guard?.pending()) return true;
    const result = await guard.prepare();
    return result === true && session === previous.current.get(id) && !guard.pending();
  }, []);

  const closing = useRef(false);
  const prepareClose = useCallback(async (ids: string[]) => {
    if (closing.current) return false;
    closing.current = true;
    try {
      const targets = ids.map((id) => ({ id, session: previous.current.get(id) }));
      const unsaved = new Map<string, number>();
      let saveFailed = false;
      for (const { id, session } of targets) {
        if (!session || session.disposed) return false;
        const guard = session.guard;
        if (!guard?.pending()) continue;
        const revision = guard.revision();
        const result = await guard.prepare();
        if (session.disposed) return false;
        if (result === false) {
          activateDoc(id);
          return false;
        }
        if (result === "discard" || result === "confirm") {
          saveFailed ||= result === "discard";
          if (result === "discard" && guard.revision() !== revision) return false;
          // A manual editor may have folded its live block into the draft.
          unsaved.set(id, guard.revision());
        }
      }
      if (unsaved.size) {
        const approved = await new Promise<boolean>((resolve) => setDiscard({ saveFailed, ids: [...unsaved.keys()], resolve }));
        if (!approved) return false;
      }
      // A lock, deletion, reopened tab or fresh edit may have raced an async save.
      return targets.every(({ id, session }) => session && session === previous.current.get(id)
        && (!session.guard?.pending() || unsaved.get(id) === session.guard.revision()));
    } catch {
      return false;
    } finally {
      closing.current = false;
    }
  }, [activateDoc]);

  useEffect(() => {
    let approved: Map<TabSession, number> | null = null;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      const permit = approved;
      approved = null;
      if (![...previous.current.values()].some((session) => session.guard?.pending()
        && permit?.get(session) !== session.guard.revision())) return;
      event.preventDefault();
      event.returnValue = false;
    };
    window.addEventListener("beforeunload", beforeUnload);
    const unsubscribe = window.desktop.onPrepareWorkspaceClose(async () => {
      const targets = new Map(previous.current);
      const ok = await prepareClose([...targets.keys()]);
      if (ok) {
        approved = new Map();
        for (const session of targets.values()) {
          if (session.guard?.pending()) approved.set(session, session.guard.revision());
        }
      }
      await window.desktop.finishWorkspaceClose(ok);
    });
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      unsubscribe();
    };
  }, [prepareClose]);

  const confirmation = (
    <ConfirmDialog
      open={!!discard}
      title={t[discard?.saveFailed ? "common.saveFailed" : "workspace.unsaved"]}
      message={t[discard?.saveFailed ? "workspace.discardFailed" : "workspace.confirmDiscard"].replace("{names}", tabs
        .filter((tab) => discard?.ids.includes(tab.id)).map((tab) => tabBehavior(tab).title(t)).join(", "))}
      confirmLabel={t["workspace.discard"]}
      onConfirm={() => discard?.resolve(true)}
      onClose={() => { discard?.resolve(false); setDiscard(null); }}
    />
  );
  return { sessions, dirtyIds, reportDirty, prepareClose, flushTab, confirmation };
}
