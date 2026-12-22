import { useEffect, useState } from "react";
import Button from "./components/Button";
import { useT } from "./i18n";
import { dismissSplash } from "./lib/motion";
import type { RootAction, RootState } from "./shared/models";

export default function DataRootStartup() {
  const { t } = useT();
  const [state, setState] = useState<RootState>("starting");
  const [busy, setBusy] = useState(false);

  async function run(action: RootAction) {
    setBusy(true);
    try {
      setState(await window.desktop.dataRoot(action));
    } catch {
      setState("invalid");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    dismissSplash();
    void run("status");
  }, []);
  const choices = state === "choose" || state === "failed";
  return (
    <main className="flex h-screen flex-col gap-5 overflow-y-auto bg-base px-10 py-8 text-primary">
      <h1 className="text-xl font-semibold">{t["root.title"]}</h1>
      <p role="status" className="text-sm leading-relaxed text-secondary">{t[`root.${state}`]}</p>
      <div className="flex flex-wrap gap-2">
        {choices && <>
          <Button variant="primary" disabled={busy} onClick={() => run("create")}>{t["root.create"]}</Button>
          <Button variant="soft" disabled={busy} onClick={() => run("open")}>{t["root.open"]}</Button>
        </>}
        {(state === "missing" || state === "invalid") &&
          <Button variant="primary" disabled={busy} onClick={() => run("retry")}>{t["root.retry"]}</Button>}
        {state === "missing" &&
          <Button variant="soft" disabled={busy} onClick={() => run("relocate")}>{t["root.relocate"]}</Button>}
        <Button variant="ghost" disabled={busy || state === "starting"} onClick={() => run("quit")}>{t["root.quit"]}</Button>
      </div>
    </main>
  );
}
