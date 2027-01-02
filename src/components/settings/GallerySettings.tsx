import { ArrowLeftRight, Unplug } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "../../i18n";
import { useGalleryConnection } from "../../lib/useGalleryConnection";
import type { GalleryState } from "../../shared/models";
import Badge from "../Badge";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import GalleryConnectionActions from "../GalleryConnectionActions";
import { useGalleryTask } from "../../lib/useGalleryTask";
import Modal from "../Modal";
import { SkeletonRows } from "../Skeleton";
import { DirectoryActions } from "./StorageOverview";
import { LocationRow, SettingAction, SettingRow } from "./controls";

export function useGallerySettings(visible: boolean) {
  const { t } = useT();
  const [state, setState] = useState<GalleryState>();
  const [dialog, setDialog] = useState<"switch" | "disconnect">();
  const connection = useGalleryConnection(setState);
  const { pending, run, label } = connection;
  const { registration, issue, session } = state ?? {};
  const task = useGalleryTask(visible ? session ?? "" : "");
  const taskBusy = task.blocked;
  const blocked = !!pending || !!state?.taskActive || taskBusy;

  useEffect(() => {
    if (!visible || pending) return;
    let alive = true;
    let checking = false;
    const refresh = async () => {
      if (checking) return;
      checking = true;
      try {
        const next = await window.desktop.gallery("status");
        if (alive) setState(next);
      } catch {
        if (alive) setState({ connected: false, registration: null, issue: "access" });
      } finally { checking = false; }
    };
    void refresh();
    const timer = session ? window.setInterval(refresh, 5000) : undefined;
    const off = window.desktop.onGalleryChanged(refresh);
    const offHealth = window.desktop.onGalleryHealth(refresh);
    window.addEventListener("focus", refresh);
    return () => {
      alive = false;
      off();
      offHealth();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [visible, pending, session, taskBusy]);

  useEffect(() => {
    setDialog(undefined);
  }, [session]);

  const disconnect = <Button variant="ghost-danger" size="icon-sm" disabled={blocked}
    title={label("disconnect")} aria-label={label("disconnect")} onClick={() => setDialog("disconnect")}>
    <Unplug size={15} />
  </Button>;
  const issueColor = issue === "taskBusy" ? "text-secondary" : "text-danger";
  const issueText = issue ? t[`gallery.${issue}`] : undefined;
  const location = <>
    {!state ? <SkeletonRows count={1} /> : <>
      {registration ? (
        <LocationRow
          label={t["storage.externalLibrary"]}
          badges={<Badge role="status" variant={session ? "neutral" : "outline"}>{session ? t["gallery.online"] : t["gallery.disconnected"]}</Badge>}
          path={registration.root}
          caption={!session && issueText ? <span role="alert" className={issueColor}>{issueText}</span> : undefined}
          actions={session ? <>
            <DirectoryActions root={registration.root} />
            <Button variant="ghost" size="icon-sm" disabled={blocked} onClick={() => setDialog("switch")}
              title={t["gallery.switch"]} aria-label={t["gallery.switch"]}>
              <ArrowLeftRight size={15} />
            </Button>
            {disconnect}
          </> : <>
            <DirectoryActions root={registration.root} offline />
            {disconnect}
            <GalleryConnectionActions connection={connection} mode="offline" actionButton={SettingAction} />
          </>}
        />
      ) : issue === "registration" ? (
        <SettingRow label={t["storage.externalLibrary"]} description={issueText}>{disconnect}</SettingRow>
      ) : (
        <LocationRow
          label={t["storage.externalLibrary"]}
          badges={<Badge variant="outline">{t["gallery.disconnected"]}</Badge>}
          caption={issueText ? <span role="alert" className={issueColor}>{issueText}</span> : t["gallery.intro"]}
          actions={<GalleryConnectionActions connection={connection} mode="new" actionButton={SettingAction} />}
        />
      )}
    </>}
    {dialog === "switch" && session && <Modal open size="md" icon={ArrowLeftRight} title={t["gallery.switch"]}
      scrollIndicator="none" closeOnBackdrop={!pending} closeOnEscape={!pending}
      onClose={() => { if (!pending) setDialog(undefined); }}
      footer={<>
        <Button variant="secondary" size="sm" disabled={!!pending} aria-busy={pending === "switchCreate"}
          onClick={() => void run("switchCreate")}>
          {label("switchCreate")}
        </Button>
        <Button variant="primary" size="sm" disabled={!!pending} aria-busy={pending === "switchOpen"}
          onClick={() => void run("switchOpen")}>
          {label("switchOpen")}
        </Button>
      </>}>
      <p className="text-body leading-relaxed text-secondary">{t["gallery.switchHint"]}</p>
    </Modal>}
    <ConfirmDialog open={dialog === "disconnect"} title={t["gallery.disconnectTitle"]}
      message={t["gallery.disconnectConfirm"]} confirmLabel={t["gallery.disconnect"]}
      onConfirm={() => run("disconnect")} onClose={() => setDialog(undefined)} />
  </>;
  return { location, state, task, blocked };
}
