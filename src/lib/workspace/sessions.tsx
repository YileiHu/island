import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";

export interface CloseGuard {
  pending: () => boolean;
  /** Changes on every edit, including edits while a close is awaiting other tabs. */
  revision: () => number;
  // Return false to veto (e.g. a conflict with its own resolution dialog).
  prepare: () => Promise<boolean | "discard" | "confirm">;
}

// Instances live as long as their tab, independent of pane mount/unmount.
// No editor instances, DOM nodes or drafts go into workspace_v2.
export class TabSession {
  private values = new Map<symbol, unknown>();
  guard?: CloseGuard;
  disposed = false;

  slot<T>(key: symbol, initial: () => T): T {
    if (!this.values.has(key)) this.values.set(key, initial());
    return this.values.get(key) as T;
  }

  dispose() {
    this.disposed = true;
    this.values.clear();
    this.guard = undefined;
  }
}

export const TabSessionContext = createContext<TabSession | null>(null);

/** A page turn or rename may proceed only after the last edit was written. */
export async function flushSession(session: TabSession | undefined) {
  const guard = session?.guard;
  if (!guard?.pending()) return true;
  return await guard.prepare() === true && session?.guard === guard && !guard.pending();
}

// Each module owns the shape of its session data. Embedded editors outside
// the workspace use their normal component lifetime.
export function createSessionSlot<T>(initial: () => T) {
  const key = Symbol();
  return function useSessionSlot() {
    const session = useContext(TabSessionContext);
    const [value] = useState(() => session ? session.slot(key, initial) : initial());
    return value;
  };
}

export const DirtyContext = createContext<(session: TabSession, dirty: boolean) => void>(() => {});

export function useTabGuard(dirty: boolean, guard: CloseGuard) {
  const session = useContext(TabSessionContext);
  const report = useContext(DirtyContext);
  const current = useRef(guard);
  useLayoutEffect(() => { current.current = guard; });
  useLayoutEffect(() => {
    if (!session) return;
    session.guard = {
      pending: () => current.current.pending(),
      revision: () => current.current.revision(),
      prepare: () => current.current.prepare(),
    };
    return () => { session.guard = undefined; };
  }, [session]);
  useLayoutEffect(() => {
    if (!session) return;
    report(session, dirty);
    return () => { if (dirty) report(session, false); };
  }, [session, report, dirty]);
  return session;
}
