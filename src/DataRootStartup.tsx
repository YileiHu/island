import { useEffect, useState } from "react";
import { FolderOpen, FolderPlus, RefreshCw } from "lucide-react";
import Button from "./components/Button";
import IslandHorizon from "./components/IslandHorizon";
import { LocationPath } from "./components/LocationPath";
import Spinner from "./components/Spinner";
import { useT } from "./i18n";
import { dismissSplash } from "./lib/motion";
import type { RootAction, RootStartupStatus } from "./shared/models";

export default function DataRootStartup() {
  const { t } = useT();
  const [status, setStatus] = useState<RootStartupStatus>({ state: "starting", registeredPath: null });
  const [pending, setPending] = useState<RootAction | null>("status");
  const [requestFailed, setRequestFailed] = useState(false);
  const [retryFailed, setRetryFailed] = useState(false);

  async function run(action: RootAction) {
    setPending(action);
    setRetryFailed(false);
    try {
      const result = await window.desktop.dataRoot(action);
      setStatus(result);
      setRequestFailed(false);
      setRetryFailed(action === "retry" && result.state === status.state && result.state !== "choose");
    } catch {
      setRequestFailed(true);
    } finally {
      setPending(null);
    }
  }

  useEffect(() => {
    void run("status");
  }, []);

  useEffect(() => {
    if (pending !== "status") dismissSplash();
  }, [pending]);

  const { registeredPath } = status;
  const state = requestFailed ? "unavailable" : status.state;
  const busy = pending !== null;
  const starting = state === "starting";
  const retryOnly = state === "invalid" || state === "unavailable";
  const canLocate = !!registeredPath && !retryOnly;
  const canChoose = !registeredPath && !retryOnly && state !== "missing" && state !== "mismatch";
  const title = state === "choose" ? t["root.title"] : t[`root.title.${state}`];

  return (
    <main className="h-screen overflow-y-auto bg-base px-6 text-center text-primary">
      <div className="mx-auto flex min-h-full max-w-lg flex-col items-center justify-center py-6 [@media(max-height:400px)]:py-3">
        <IslandHorizon className="mb-5 w-full max-w-xs [@media(max-height:480px)]:max-w-48 [@media(max-height:400px)]:hidden" />
        <div role="status" aria-atomic="true" className="w-full text-balance">
          <h1 className="text-2xl font-semibold leading-tight">{title}</h1>
          {starting ? <Spinner className="mx-auto mt-4 text-tertiary" size={18} /> : (
            <div className="mt-3 text-body leading-relaxed text-secondary">
              <p>{state === "failed" && registeredPath ? t["root.inUseHint"] : t[`root.hint.${state}`]}</p>
              {canLocate && (state === "missing" || state === "failed") && <p>{t["root.locateHint"]}</p>}
              {retryFailed && <p className="mt-1 text-control text-warning">{t["root.retryFailed"]}</p>}
            </div>
          )}
        </div>
        {!starting && <>
          {registeredPath && (
            <div className="mt-4 flex max-w-full flex-wrap items-baseline justify-center gap-x-2 gap-y-1 text-caption text-tertiary">
              <span>{t["root.originalPath"]}</span>
              <LocationPath value={registeredPath} className="max-w-full" />
            </div>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-2.5 [@media(max-height:400px)]:mt-4">
            {canChoose ? <>
              <Button variant="primary" disabled={busy} onClick={() => run("create")}>
                <FolderPlus size={16} />{t["root.create"]}
              </Button>
              <Button variant="soft" disabled={busy} onClick={() => run("open")}>
                <FolderOpen size={16} />{t["root.open"]}
              </Button>
            </> : <>
              <Button variant="primary" disabled={busy} onClick={() => run("retry")}>
                {pending === "retry" ? <Spinner size={16} /> : <RefreshCw size={16} />}
                {pending === "retry" ? t["root.retrying"] : t["root.retry"]}
              </Button>
              {canLocate && (
                <Button variant="soft" disabled={busy} onClick={() => run("relocate")}>
                  <FolderOpen size={16} />{t["root.relocate"]}
                </Button>
              )}
            </>}
          </div>
          <Button className="mt-2" variant="plain" size="xs" disabled={busy} onClick={() => run("quit")}>
            {t["root.quitApp"]}
          </Button>
        </>}
      </div>
    </main>
  );
}
